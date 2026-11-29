import { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, handleRouteError, ok } from '@/lib/http';
import { verifySession } from '@/lib/auth';
import { getAllBlockedIps, persistIpBlockInRedis, removeIpBlockInRedis } from '@/lib/rateLimitRedis';
import { recordAuditLog } from '@/lib/audit';

const blockActionSchema = z.object({
  ip: z.string().trim().min(3).max(100),
  action: z.enum(['BLOCK', 'UNBLOCK']).default('BLOCK'),
  reason: z.string().trim().max(300).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional().default(30),
});

export async function GET(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) return fail('UNAUTHORIZED', 'Authentication required', 401);
    if (!session.roles.includes('ADMIN')) return fail('ACCESS_DENIED', 'Admin privileges required', 403);

    const blocked = await getAllBlockedIps();
    return ok({ blocked });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) return fail('UNAUTHORIZED', 'Authentication required', 401);
    if (!session.roles.includes('ADMIN')) return fail('ACCESS_DENIED', 'Admin privileges required', 403);

    const parsed = blockActionSchema.parse(await request.json());

    if (parsed.action === 'UNBLOCK') {
      await removeIpBlockInRedis(parsed.ip);
      await recordAuditLog({
        userId: session.userId,
        action: 'IP_UNBLOCKED',
        entityType: 'SECURITY',
        entityId: parsed.ip,
        notes: `Admin unblocked IP ${parsed.ip}`,
        request,
      });
      return ok({ unblocked: true, ip: parsed.ip });
    }

    await persistIpBlockInRedis(
      parsed.ip,
      parsed.reason || 'Manually blocked by Administrator',
      parsed.durationMinutes * 60
    );
    await recordAuditLog({
      userId: session.userId,
      action: 'IP_BLOCKED',
      entityType: 'SECURITY',
      entityId: parsed.ip,
      notes: `Admin blocked IP ${parsed.ip} for ${parsed.durationMinutes} min`,
      request,
    });
    return ok({ blocked: true, ip: parsed.ip, durationMinutes: parsed.durationMinutes });
  } catch (error) {
    return handleRouteError(error);
  }
}
