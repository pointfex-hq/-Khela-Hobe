import { NextRequest } from 'next/server';
import { z } from 'zod';
import { OrganizerApprovalStatus, UserRole } from '@prisma/client';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { toUserDto, verifySession } from '@/lib/auth';
import { invalidateUserCache } from '@/lib/cache';
import { recordAuditLog } from '@/lib/audit';

const updateRolesSchema = z.object({
  roles: z
    .array(z.enum(['PLAYER', 'ORGANIZER', 'GUARDIAN', 'ADMIN']))
    .min(1, 'At least one role must remain assigned to the account'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }
    if (!session.roles.includes('ADMIN')) {
      return fail('ACCESS_DENIED', 'Admin privileges required', 403);
    }

    const { id } = await context.params;
    const targetUser = await prisma.user.findUnique({
      where: { id },
      include: { roles: true },
    });
    if (!targetUser) {
      return fail('RESOURCE_NOT_FOUND', 'User not found', 404);
    }

    const body = await request.json();
    const parsed = updateRolesSchema.parse(body);
    const desiredRoles = Array.from(new Set(parsed.roles)) as UserRole[];

    if (id === session.userId && !desiredRoles.includes(UserRole.ADMIN)) {
      return fail(
        'BAD_REQUEST',
        'You cannot revoke your own ADMIN access while signed in.',
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.userRoleAssignment.deleteMany({
        where: { userId: id },
      });
      await tx.userRoleAssignment.createMany({
        data: desiredRoles.map((role) => ({
          userId: id,
          role,
          grantedBy: session.userId,
        })),
      });

      const approvalUpdate: { organizerApprovalStatus?: OrganizerApprovalStatus; quickMatchHostEnabled?: boolean } = {};
      if (desiredRoles.includes(UserRole.ORGANIZER) && targetUser.organizerApprovalStatus !== OrganizerApprovalStatus.APPROVED) {
        approvalUpdate.organizerApprovalStatus = OrganizerApprovalStatus.APPROVED;
        approvalUpdate.quickMatchHostEnabled = true;
      }

      return tx.user.update({
        where: { id },
        data: {
          ...approvalUpdate,
          ...(desiredRoles.includes(UserRole.GUARDIAN) ? { parentalControlEnabled: true } : {}),
        },
        include: {
          roles: true,
          playerProfile: { include: { safetyProfile: true } },
        },
      });
    });

    await invalidateUserCache(id);
    await recordAuditLog({
      userId: session.userId,
      action: 'USER_ROLES_UPDATED',
      entityType: 'USER',
      entityId: id,
      notes: `Admin updated roles for ${targetUser.fullName} (${targetUser.email}) to [${desiredRoles.join(', ')}]`,
      request,
    });

    return ok(toUserDto(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}
