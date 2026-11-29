import { NextRequest } from 'next/server';
import { NotificationType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { verifySession } from '@/lib/auth';
import { toParticipantDto } from '@/lib/mappers';
import { ensureParticipantPass, isMatchEndedOrCancelled } from '@/lib/matchPasses';
import { invalidateMatchesCache } from '@/lib/cache';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; participantId: string }> }
) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }

    const { id, participantId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const rawCode = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';

    const match = await prisma.match.findUnique({ where: { id } });
    if (!match) {
      return fail('RESOURCE_NOT_FOUND', 'Match not found', 404);
    }

    const isAdmin = session.roles.includes('ADMIN');
    if (match.organizerId !== session.userId && !isAdmin) {
      return fail('ACCESS_DENIED', 'Only the organizer can check in participants', 403);
    }

    if (isMatchEndedOrCancelled(match)) {
      return fail('BAD_REQUEST', 'This match has ended or been cancelled. Passes are no longer active.', 400);
    }

    const participant = await prisma.matchParticipant.findFirst({
      where: {
        matchId: id,
        OR: [{ id: participantId }, { userId: participantId }],
        leftAt: null,
      },
      include: {
        user: { select: { fullName: true, profileImageUrl: true } },
      },
    });
    if (!participant) {
      return fail('RESOURCE_NOT_FOUND', 'Participant not found', 404);
    }

    const ensured = await ensureParticipantPass(participant);

    if (participant.checkedInAt || participant.passStatus === 'USED') {
      return fail('CONFLICT', `${participant.user.fullName} has already been checked in.`, 409);
    }

    if (rawCode) {
      const matchesOtp = rawCode === ensured.passCode.toUpperCase();
      const matchesToken = rawCode === ensured.passToken.toUpperCase();
      if (!matchesOtp && !matchesToken) {
        return fail(
          'INVALID_PASS_CODE',
          'Pass code does not match. Ask the player for their 6-digit Quick Match OTP.',
          400
        );
      }
    }

    const updated = await prisma.matchParticipant.update({
      where: { id: participant.id },
      data: {
        passStatus: 'USED',
        checkedInAt: new Date(),
        checkedInBy: session.userId,
      },
      include: {
        user: { select: { fullName: true, profileImageUrl: true } },
      },
    });

    await prisma.notification.create({
      data: {
        userId: participant.userId,
        type: NotificationType.MATCH_JOIN_CONFIRMED,
        title: 'Quick Match Pass Confirmed',
        message: `Your one-time pass for "${match.title}" was verified by the organizer at check-in.`,
        link: `/matches/${id}`,
      },
    }).catch(() => {});

    await invalidateMatchesCache(id);

    return ok({
      ...toParticipantDto(updated),
      checkedIn: true,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
