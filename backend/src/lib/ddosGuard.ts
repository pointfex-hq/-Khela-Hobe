/**
 * Edge-compatible DDoS & malicious traffic IP guard.
 * Enforces sliding-window burst limits, strict auth brute-force limits,
 * exploit scanner traps, and automatic escalating IP blocks.
 */

interface IpWindowState {
  burstCount: number;
  burstResetAt: number;
  minuteCount: number;
  minuteResetAt: number;
  authCount: number;
  authResetAt: number;
  strikes: number;
}

interface BlockRecord {
  blockedUntil: number;
  reason: string;
  strikes: number;
  blockedAt: number;
}

const globalGuard = globalThis as unknown as {
  __khIpWindows?: Map<string, IpWindowState>;
  __khBlockedIps?: Map<string, BlockRecord>;
};

const ipWindows = globalGuard.__khIpWindows ?? new Map<string, IpWindowState>();
const blockedIps = globalGuard.__khBlockedIps ?? new Map<string, BlockRecord>();
globalGuard.__khIpWindows = ipWindows;
globalGuard.__khBlockedIps = blockedIps;

const BURST_WINDOW_MS = 10_000;
const BURST_LIMIT = 100; // >100 req in 10s from same IP -> block
const MINUTE_WINDOW_MS = 60_000;
const MINUTE_LIMIT = 300; // >300 req in 60s -> block
const AUTH_LIMIT_PER_MIN = 30; // >30 auth requests/min -> rate limit; >50 -> block

const TRAP_PATH_PATTERNS = [
  '/.env',
  '/.git',
  '/wp-admin',
  '/wp-login',
  '/phpmyadmin',
  '/xmlrpc.php',
  '/cgi-bin',
];

export function extractClientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const cfIp = headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  return 'unknown';
}

function pruneExpiredMaps(now: number) {
  if (ipWindows.size > 5000) {
    for (const [k, v] of ipWindows.entries()) {
      if (v.minuteResetAt < now && v.authResetAt < now) {
        ipWindows.delete(k);
      }
    }
  }
  for (const [ip, rec] of blockedIps.entries()) {
    if (rec.blockedUntil <= now) {
      blockedIps.delete(ip);
    }
  }
}

export function blockIpAddress(ip: string, reason: string, baseDurationMs = 15 * 60_000): BlockRecord {
  const now = Date.now();
  const prev = blockedIps.get(ip);
  const strikes = (prev?.strikes || 0) + 1;
  const durationMs = strikes >= 2 ? Math.min(60 * 60_000, baseDurationMs * strikes) : baseDurationMs;
  const rec: BlockRecord = {
    blockedAt: now,
    blockedUntil: now + durationMs,
    reason,
    strikes,
  };
  blockedIps.set(ip, rec);
  return rec;
}

export function unblockIpAddress(ip: string): boolean {
  ipWindows.delete(ip);
  return blockedIps.delete(ip);
}

export function listBlockedIps(): Array<{ ip: string } & BlockRecord> {
  const now = Date.now();
  pruneExpiredMaps(now);
  return Array.from(blockedIps.entries()).map(([ip, rec]) => ({ ip, ...rec }));
}

export type DdosCheckResult =
  | { allowed: true }
  | {
      allowed: false;
      status: 403 | 429;
      code: 'IP_BLOCKED' | 'RATE_LIMIT_EXCEEDED';
      message: string;
      retryAfterSeconds: number;
    };

export function checkDdosAndRateLimit(ip: string, pathname: string): DdosCheckResult {
  const now = Date.now();
  if (ipWindows.size > 4000 || blockedIps.size > 500) {
    pruneExpiredMaps(now);
  }

  // Always check blocklist first (even before allowing requests through)
  const existingBlock = blockedIps.get(ip);
  if (existingBlock && existingBlock.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existingBlock.blockedUntil - now) / 1000));
    return {
      allowed: false,
      status: 403,
      code: 'IP_BLOCKED',
      message: `Access temporarily blocked (${existingBlock.reason}). Try again in ${Math.ceil(retryAfterSeconds / 60)} min.`,
      retryAfterSeconds,
    };
  }
  if (existingBlock && existingBlock.blockedUntil <= now) {
    blockedIps.delete(ip);
  }

  const lowerPath = pathname.toLowerCase();
  if (TRAP_PATH_PATTERNS.some((p) => lowerPath.includes(p))) {
    const rec = blockIpAddress(ip, 'Suspicious vulnerability scan probe', 60 * 60_000);
    return {
      allowed: false,
      status: 403,
      code: 'IP_BLOCKED',
      message: 'Blocked due to suspicious probe activity.',
      retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
    };
  }

  // Only rate-limit identifiable client IPs; never share one bucket for 'unknown' proxy headers
  if (!ip || ip === 'unknown' || ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
    return { allowed: true };
  }

  const state: IpWindowState = ipWindows.get(ip) ?? {
    burstCount: 0,
    burstResetAt: now + BURST_WINDOW_MS,
    minuteCount: 0,
    minuteResetAt: now + MINUTE_WINDOW_MS,
    authCount: 0,
    authResetAt: now + MINUTE_WINDOW_MS,
    strikes: 0,
  };

  if (now > state.burstResetAt) {
    state.burstCount = 0;
    state.burstResetAt = now + BURST_WINDOW_MS;
  }
  if (now > state.minuteResetAt) {
    state.minuteCount = 0;
    state.minuteResetAt = now + MINUTE_WINDOW_MS;
  }
  if (now > state.authResetAt) {
    state.authCount = 0;
    state.authResetAt = now + MINUTE_WINDOW_MS;
  }

  state.burstCount += 1;
  state.minuteCount += 1;

  const isAuthEndpoint =
    lowerPath.startsWith('/api/v1/auth/login') ||
    lowerPath.startsWith('/api/v1/auth/register') ||
    lowerPath.startsWith('/api/v1/auth/forgot-password') ||
    lowerPath.startsWith('/api/v1/auth/resend-otp') ||
    lowerPath.startsWith('/api/v1/auth/verify-email');

  if (isAuthEndpoint) {
    state.authCount += 1;
  }

  ipWindows.set(ip, state);

  if (state.burstCount > BURST_LIMIT) {
    const rec = blockIpAddress(ip, 'High-frequency DDoS burst detected');
    return {
      allowed: false,
      status: 403,
      code: 'IP_BLOCKED',
      message: 'Your IP address has been temporarily blocked due to excessive request flooding.',
      retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
    };
  }

  if (state.minuteCount > MINUTE_LIMIT) {
    const rec = blockIpAddress(ip, 'Sustained request flood detected');
    return {
      allowed: false,
      status: 403,
      code: 'IP_BLOCKED',
      message: 'Your IP address has been temporarily blocked due to excessive traffic.',
      retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
    };
  }

  if (isAuthEndpoint && state.authCount > AUTH_LIMIT_PER_MIN) {
    if (state.authCount > 50) {
      const rec = blockIpAddress(ip, 'Authentication brute-force flood detected');
      return {
        allowed: false,
        status: 403,
        code: 'IP_BLOCKED',
        message: 'Your IP has been blocked due to repeated authentication flooding.',
        retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
      };
    }
    return {
      allowed: false,
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please wait a minute before trying again.',
      retryAfterSeconds: Math.max(1, Math.ceil((state.authResetAt - now) / 1000)),
    };
  }

  return { allowed: true };
}
