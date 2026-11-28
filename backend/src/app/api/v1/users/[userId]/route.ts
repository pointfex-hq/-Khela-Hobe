import { NextRequest } from 'next/server';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { getEnrichedUserProfile, verifySession } from '@/lib/auth';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await context.params;
    const dto = await getEnrichedUserProfile(userId);

    if (!dto) {
      return fail('RESOURCE_NOT_FOUND', 'User not found', 404);
    }

    const session = await verifySession(request);
    const isSelfOrAdmin = Boolean(
      session && (session.userId === userId || session.roles.includes('ADMIN'))
    );

    if (!isSelfOrAdmin && dto.privacy?.hidePhoneUntilAccepted !== false && dto.phoneNumber) {
      let hasAcceptedMatchTogether = false;
      if (session?.userId) {
        const shared = await prisma.match.findFirst({
          where: {
            OR: [
              {
                organizerId: session.userId,
                participants: { some: { userId, status: 'CONFIRMED', leftAt: null } },
              },
              {
                organizerId: userId,
                participants: { some: { userId: session.userId, status: 'CONFIRMED', leftAt: null } },
              },
            ],
          },
          select: { id: true },
        });
        hasAcceptedMatchTogether = Boolean(shared);
      }
      if (!hasAcceptedMatchTogether) {
        return ok({ ...dto, phoneNumber: null });
      }
    }

    return ok(dto);
  } catch (error) {
    return handleRouteError(error);
  }
}
