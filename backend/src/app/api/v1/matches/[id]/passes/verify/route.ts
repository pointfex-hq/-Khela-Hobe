import { NextRequest } from 'next/server';
import { z } from 'zod';
import { NotificationType, ParticipantStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { verifySession } from '@/lib/auth';
import { toParticipantDto } from '@/lib/mappers';
import { extractMatchPassCode, isMatchEndedOrCancelled } from '@/lib/matchPasses';
import { invalidateMatchesCache } from '@/lib/cache';

const verifySchema = z.object({
  code: z.string().trim().min(3, 'Enter or scan a valid pass code'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = verifySchema.parse(body);

    const match = await prisma.match.findUnique({ where: { id } });
    if (!match) {
      return fail('RESOURCE_NOT_FOUND', 'Match not found', 404);
    }

    const isAdmin = session.roles.includes('ADMIN');
    if (match.organizerId !== session.userId && !isAdmin) {
      return fail('ACCESS_DENIED', 'Only the match organizer can verify player passes', 403);
    }

    if (isMatchEndedOrCancelled(match)) {
      return ok({
        status: 'EXPIRED',
        message: 'This match has ended or been cancelled. Quick match passes have expired.',
        data: null,
      });
    }

    const extracted = extractMatchPassCode(parsed.code);
    if (extracted.matchId && extracted.matchId !== id) {
      return ok({
        status: 'INVALID',
        message: 'This pass belongs to a different match.',
        data: null,
      });
    }

    const participant = await prisma.matchParticipant.findFirst({
      where: {
        matchId: id,
        status: ParticipantStatus.CONFIRMED,
        leftAt: null,
        OR: [
          { passCode: extracted.code },
          { passToken: extracted.code },
        ],
      },
      include: {
        user: { select: { fullName: true, profileImageUrl: true, phoneNumber: true } },
      },
    });

    if (!participant) {
      return ok({
        status: 'INVALID',
        message: 'No active player pass matched this code for this match.',
        data: null,
      });
    }

    if (participant.checkedInAt || participant.passStatus === 'USED') {
      return ok({
        status: 'ALREADY_USED',
        message: `${participant.user.fullName}'s one-time pass was already verified & checked in.`,
        data: toParticipantDto(participant),
      });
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
        message: `Your one-time pass for "${match.title}" was verified by the organizer.`,
        link: `/matches/${id}`,
      },
    }).catch(() => {});

    await invalidateMatchesCache(id);

    return ok({
      status: 'CHECKED_IN_SUCCESS',
      message: `${updated.user.fullName} verified and confirmed at match check-in!`,
      data: toParticipantDto(updated),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
