import { NextRequest } from 'next/server';
import { MatchStatus, ParticipantStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok, toEpoch } from '@/lib/http';
import { verifySession } from '@/lib/auth';
import { ensureParticipantPass } from '@/lib/matchPasses';

export async function GET(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }

    const now = new Date();
    const rows = await prisma.matchParticipant.findMany({
      where: {
        userId: session.userId,
        status: ParticipantStatus.CONFIRMED,
        leftAt: null,
        match: {
          status: { notIn: [MatchStatus.COMPLETED, MatchStatus.CANCELLED] },
          endTime: { gte: now },
        },
      },
      orderBy: { match: { startTime: 'asc' } },
      include: {
        match: {
          include: {
            sport: { select: { name: true } },
            venue: { select: { name: true, city: true, area: true } },
            organizer: { select: { fullName: true } },
          },
        },
      },
    });

    const passes = await Promise.all(
      rows.map(async (row) => {
        const ensured = await ensureParticipantPass(row);
        const venueLabel =
          row.match.venue?.name || row.match.locationName || row.match.area || row.match.city;

        return {
          id: row.id,
          participantId: row.id,
          matchId: row.matchId,
          matchTitle: row.match.title,
          sport: row.match.sport?.name || 'Quick Match',
          venue: `${venueLabel}, ${row.match.city}`,
          organizerName: row.match.organizer?.fullName || 'Organizer',
          startTime: toEpoch(row.match.startTime),
          endTime: toEpoch(row.match.endTime),
          passCode: ensured.passCode,
          passToken: ensured.passToken,
          passStatus: row.checkedInAt ? 'USED' : ensured.passStatus,
          checkedIn: Boolean(row.checkedInAt) || ensured.passStatus === 'USED',
          checkedInAt: toEpoch(row.checkedInAt),
          qrPayload: JSON.stringify({
            type: 'MATCH_PASS',
            matchId: row.matchId,
            passToken: ensured.passToken,
            code: ensured.passCode,
          }),
        };
      })
    );

    return ok(passes);
  } catch (error) {
    return handleRouteError(error);
  }
}
