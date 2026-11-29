import { getRedisClientConnected } from '@/lib/cache';
import { blockIpAddress, listBlockedIps, unblockIpAddress } from '@/lib/ddosGuard';

const BLOCK_KEY_PREFIX = 'kh:ddos:blocked:';

export async function persistIpBlockInRedis(
  ip: string,
  reason: string,
  ttlSeconds = 900
): Promise<void> {
  blockIpAddress(ip, reason, ttlSeconds * 1000);
  const client = await getRedisClientConnected();
  if (!client) return;
  try {
    await client.set(
      `${BLOCK_KEY_PREFIX}${ip}`,
      JSON.stringify({ ip, reason, blockedAt: Date.now(), blockedUntil: Date.now() + ttlSeconds * 1000 }),
      'EX',
      ttlSeconds
    );
  } catch {
    // Fall back to in-memory blocklist if Redis transient error
  }
}

export async function removeIpBlockInRedis(ip: string): Promise<void> {
  unblockIpAddress(ip);
  const client = await getRedisClientConnected();
  if (!client) return;
  try {
    await client.del(`${BLOCK_KEY_PREFIX}${ip}`);
  } catch {
    // Ignore transient Redis error
  }
}

export async function getAllBlockedIps(): Promise<
  Array<{ ip: string; reason: string; blockedAt: number; blockedUntil: number; source: string }>
> {
  const merged = new Map<
    string,
    { ip: string; reason: string; blockedAt: number; blockedUntil: number; source: string }
  >();

  for (const item of listBlockedIps()) {
    merged.set(item.ip, {
      ip: item.ip,
      reason: item.reason,
      blockedAt: item.blockedAt,
      blockedUntil: item.blockedUntil,
      source: 'edge-guard',
    });
  }

  const client = await getRedisClientConnected();
  if (client) {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${BLOCK_KEY_PREFIX}*`, 'COUNT', 100);
        cursor = nextCursor;
        for (const k of keys) {
          const raw = await client.get(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw) as {
            ip?: string;
            reason?: string;
            blockedAt?: number;
            blockedUntil?: number;
          };
          const ip = parsed.ip || k.replace(BLOCK_KEY_PREFIX, '');
          merged.set(ip, {
            ip,
            reason: parsed.reason || 'Blocked by security guard',
            blockedAt: parsed.blockedAt || Date.now(),
            blockedUntil: parsed.blockedUntil || Date.now() + 900_000,
            source: 'redis-cloud',
          });
        }
      } while (cursor !== '0');
    } catch {
      // Ignore Redis scan error
    }
  }

  return Array.from(merged.values());
}
