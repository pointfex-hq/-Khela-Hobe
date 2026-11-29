import { NextRequest } from 'next/server';
import { ParticipantStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { verifySession } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }

    const userId = session.userId;

    const [participations, organizedCount, ratings] = await Promise.all([
      prisma.matchParticipant.findMany({
        where: {
          userId,
          status: { in: [ParticipantStatus.CONFIRMED, ParticipantStatus.PENDING, ParticipantStatus.NO_SHOW] },
          leftAt: null,
        },
        orderBy: { joinedAt: 'desc' },
        include: {
          match: {
            select: {
              id: true,
              title: true,
              startTime: true,
              status: true,
              organizerId: true,
              sport: { select: { name: true } },
            },
          },
        },
      }),
      prisma.match.count({
        where: { organizerId: userId, status: { notIn: ['DRAFT', 'ARCHIVED'] } },
      }),
      prisma.userRating.aggregate({
        where: { targetUserId: userId },
        _avg: { score: true },
        _count: { score: true },
      }),
    ]);

    const confirmedCount = participations.filter((p) => p.status === ParticipantStatus.CONFIRMED).length;
    const noShowCount = participations.filter((p) => p.status === ParticipantStatus.NO_SHOW).length;
    const totalResolved = confirmedCount + noShowCount;
    const showUpRate = totalResolved > 0 ? Math.round((confirmedCount / totalResolved) * 100) : 100;
    const reputation = ratings._avg.score
      ? Math.round((ratings._avg.score / 5) * 100)
      : showUpRate;

    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const activityMap = new Map<string, { label: string; matches: number }>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      activityMap.set(d.toISOString().slice(0, 10), {
        label: weekdayNames[d.getDay()],
        matches: 0,
      });
    }

    const sportCounts = new Map<string, number>();
    let upcomingCount = 0;
    const now = Date.now();

    for (const p of participations) {
      const sp = p.match.sport?.name || 'Sport';
      sportCounts.set(sp, (sportCounts.get(sp) || 0) + 1);
      if (
        p.match.startTime.getTime() >= now &&
        !['CANCELLED', 'COMPLETED', 'ARCHIVED', 'DRAFT'].includes(p.match.status)
      ) {
        upcomingCount += 1;
      }
      const key = p.match.startTime.toISOString().slice(0, 10);
      const bucket = activityMap.get(key);
      if (bucket) bucket.matches += 1;
    }

    return ok({
      matchesPlayed: confirmedCount,
      matchesOrganized: organizedCount,
      upcomingCount,
      noShowCount,
      showUpRate,
      reputation,
      ratingAverage: ratings._avg.score ? Number(ratings._avg.score.toFixed(2)) : null,
      ratingCount: ratings._count.score,
      weeklyTrend: Array.from(activityMap.values()),
      sportBreakdown: Array.from(sportCounts.entries()).map(([sport, count]) => ({ sport, count })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
