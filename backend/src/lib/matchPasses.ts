import { randomBytes, randomInt } from 'crypto';
import { ParticipantStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { normalizeGender, resolveProfileAge } from '@/lib/eligibility';

export function generateMatchPassData() {
  const passCode = String(randomInt(100000, 1000000));
  const passToken = `KH-MP-${randomBytes(3).toString('hex').toUpperCase()}`;
  return {
    passCode,
    passToken,
    passStatus: 'ACTIVE',
  };
}

export function isMatchEndedOrCancelled(match: {
  status?: string | null;
  endTime?: Date | string | null;
}): boolean {
  const st = String(match.status || '').toUpperCase();
  if (st === 'COMPLETED' || st === 'CANCELLED') return true;
  if (match.endTime) {
    const endMs = new Date(match.endTime).getTime();
    if (!Number.isNaN(endMs) && Date.now() > endMs) return true;
  }
  return false;
}

export function extractMatchPassCode(rawInput: string): {
  code: string;
  matchId?: string;
  participantId?: string;
} {
  const trimmed = rawInput.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        code?: string;
        passCode?: string;
        passToken?: string;
        matchId?: string;
        participantId?: string;
      };
      const code = String(parsed.passToken || parsed.code || parsed.passCode || '').trim().toUpperCase();
      return {
        code,
        matchId: parsed.matchId,
        participantId: parsed.participantId,
      };
    } catch {
      // Fall through to literal string
    }
  }
  return { code: trimmed.toUpperCase() };
}

export async function ensureParticipantPass(participant: {
  id: string;
  passCode?: string | null;
  passToken?: string | null;
  passStatus?: string | null;
}) {
  if (participant.passCode && participant.passToken) {
    return {
      passCode: participant.passCode,
      passToken: participant.passToken,
      passStatus: participant.passStatus || 'ACTIVE',
    };
  }
  const generated = generateMatchPassData();
  await prisma.matchParticipant.update({
    where: { id: participant.id },
    data: {
      passCode: participant.passCode || generated.passCode,
      passToken: participant.passToken || generated.passToken,
      passStatus: participant.passStatus || 'ACTIVE',
    },
  });
  return {
    passCode: participant.passCode || generated.passCode,
    passToken: participant.passToken || generated.passToken,
    passStatus: participant.passStatus || 'ACTIVE',
  };
}

export interface EnrichedApplicantDetails {
  age: number | null;
  gender: string | null;
  city: string | null;
  area: string | null;
  skillLevel: string | null;
  bio: string | null;
  safetyId: string | null;
  stats: {
    matchesPlayed: number;
    noShowCount: number;
    showUpRate: number;
    ratingAvg: number | null;
    ratingCount: number;
  };
}

export async function buildApplicantDetailsMap(
  userIds: string[]
): Promise<Map<string, EnrichedApplicantDetails>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const map = new Map<string, EnrichedApplicantDetails>();
  if (uniqueIds.length === 0) return map;

  const [users, historyRows, ratingRows] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        city: true,
        area: true,
        bio: true,
        primarySkillLevel: true,
        playerProfile: {
          select: {
            age: true,
            dateOfBirth: true,
            gender: true,
            city: true,
            area: true,
            bio: true,
            skillLevel: true,
            safetyProfile: { select: { safetyId: true } },
          },
        },
      },
    }),
    prisma.matchParticipant.findMany({
      where: {
        userId: { in: uniqueIds },
        status: { in: [ParticipantStatus.CONFIRMED, ParticipantStatus.NO_SHOW] },
        leftAt: null,
      },
      select: { userId: true, status: true },
    }),
    prisma.userRating.groupBy({
      by: ['targetUserId'],
      where: {
        targetUserId: { in: uniqueIds },
        contextRole: 'ORGANIZER_TO_PLAYER',
      },
      _avg: { score: true },
      _count: { score: true },
    }),
  ]);

  const historyByUser = new Map<string, { confirmed: number; noShow: number }>();
  for (const row of historyRows) {
    const curr = historyByUser.get(row.userId) || { confirmed: 0, noShow: 0 };
    if (row.status === ParticipantStatus.NO_SHOW) curr.noShow += 1;
    else curr.confirmed += 1;
    historyByUser.set(row.userId, curr);
  }

  const ratingByUser = new Map(
    ratingRows.map((r) => [
      r.targetUserId,
      {
        avg: r._avg.score ? Number(r._avg.score.toFixed(2)) : null,
        count: r._count.score,
      },
    ])
  );

  for (const u of users) {
    const h = historyByUser.get(u.id) || { confirmed: 0, noShow: 0 };
    const total = h.confirmed + h.noShow;
    const showUpRate = total > 0 ? Math.round((h.confirmed / total) * 100) : 100;
    const rating = ratingByUser.get(u.id);
    const pp = u.playerProfile;

    map.set(u.id, {
      age: resolveProfileAge(pp),
      gender: normalizeGender(pp?.gender),
      city: pp?.city ?? u.city ?? null,
      area: pp?.area ?? u.area ?? null,
      skillLevel: pp?.skillLevel ?? u.primarySkillLevel ?? null,
      bio: pp?.bio ?? u.bio ?? null,
      safetyId: pp?.safetyProfile?.safetyId ?? `KH-${u.id.slice(-8).toUpperCase()}`,
      stats: {
        matchesPlayed: h.confirmed,
        noShowCount: h.noShow,
        showUpRate,
        ratingAvg: rating?.avg ?? null,
        ratingCount: rating?.count ?? 0,
      },
    });
  }

  return map;
}
