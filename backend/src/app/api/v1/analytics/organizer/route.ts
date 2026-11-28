import { NextRequest } from 'next/server';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok } from '@/lib/http';
import { verifySession } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required', 401);
    }

    const { searchParams } = new URL(request.url);
    const range = (searchParams.get('range') || '7d').toLowerCase();
    const days = range === '90d' ? 90 : range === '30d' ? 30 : 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [matches, pendingApps] = await Promise.all([
      prisma.match.findMany({
        where: { organizerId: session.userId },
        orderBy: { startTime: 'desc' },
        include: {
          sport: { select: { name: true } },
          participants: {
            where: { leftAt: null },
            select: { status: true, checkedInAt: true, passStatus: true, joinedAt: true },
          },
        },
      }),
      prisma.matchApplication.count({
        where: {
          match: { organizerId: session.userId },
          status: 'PENDING',
        },
      }),
    ]);

    const dayBuckets = new Map<string, { label: string; attended: number; noShows: number; matches: number }>();
    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const totalBuckets = days <= 7 ? 7 : 6;

    if (days <= 7) {
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        dayBuckets.set(key, {
          label: weekdayNames[d.getDay()],
          attended: 0,
          noShows: 0,
          matches: 0,
        });
      }
    } else {
      for (let i = totalBuckets - 1; i >= 0; i -= 1) {
        const key = `B-${totalBuckets - i}`;
        dayBuckets.set(key, { label: `Wk ${totalBuckets - i}`, attended: 0, noShows: 0, matches: 0 });
      }
    }

    const sportMap = new Map<string, number>();
    let totalConfirmed = 0;
    let totalNoShow = 0;
    let totalRevenue = 0;

    for (const m of matches) {
      const sportName = m.sport?.name || 'Football';
      sportMap.set(sportName, (sportMap.get(sportName) || 0) + 1);

      const confirmed = m.participants.filter((p) => p.status === 'CONFIRMED').length;
      const noShows = m.participants.filter((p) => p.status === 'NO_SHOW').length;
      totalConfirmed += confirmed;
      totalNoShow += noShows;
      totalRevenue += confirmed * ((m.feeAmount || 0) + (m.equipmentFee || 0));

      if (m.startTime >= since || m.createdAt >= since) {
        if (days <= 7) {
          const refDate = m.startTime >= since ? m.startTime : m.createdAt;
          const key = refDate.toISOString().slice(0, 10);
          const bucket = dayBuckets.get(key);
          if (bucket) {
            bucket.attended += confirmed;
            bucket.noShows += noShows;
            bucket.matches += 1;
          }
        } else {
          const ageMs = Math.max(0, Date.now() - m.startTime.getTime());
          const spanMs = days * 24 * 60 * 60 * 1000;
          const idx = Math.min(totalBuckets - 1, Math.floor(((spanMs - Math.min(ageMs, spanMs)) / spanMs) * totalBuckets));
          const key = `B-${idx + 1}`;
          const bucket = dayBuckets.get(key);
          if (bucket) {
            bucket.attended += confirmed;
            bucket.noShows += noShows;
            bucket.matches += 1;
          }
        }
      }
    }

    // Also include tournament ticket/registration volume if user organizes tournaments
    const tournaments = await prisma.tournament.findMany({
      where: { organizerId: session.userId },
      select: {
        id: true,
        sport: true,
        entryFee: true,
        registrations: { where: { status: { in: ['APPROVED', 'CONFIRMED'] } }, select: { id: true } },
        tickets: { where: { status: { not: 'CANCELLED' } }, select: { finalPrice: true } },
      },
    });
    for (const t of tournaments) {
      totalRevenue += t.registrations.length * (t.entryFee || 0);
      totalRevenue += t.tickets.reduce((sum, tk) => sum + (tk.finalPrice || 0), 0);
      sportMap.set(t.sport, (sportMap.get(t.sport) || 0) + 1);
    }

    const attendanceTrend = Array.from(dayBuckets.values());
    const showUpRate =
      totalConfirmed + totalNoShow > 0
        ? Math.round((totalConfirmed / (totalConfirmed + totalNoShow)) * 100)
        : 100;

    return ok({
      attendanceTrend,
      sportBreakdown: Array.from(sportMap.entries()).map(([sport, count]) => ({ sport, count })),
      kpis: {
        totalMatches: matches.length,
        totalTournaments: tournaments.length,
        totalConfirmedPlayers: totalConfirmed,
        totalNoShows: totalNoShow,
        pendingApplications: pendingApps,
        showUpRate,
        estimatedRevenue: Math.round(totalRevenue),
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
