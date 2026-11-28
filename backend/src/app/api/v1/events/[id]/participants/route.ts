import { NextRequest } from 'next/server';
import prisma from '@/lib/prisma';
import { fail, handleRouteError, ok, toEpoch } from '@/lib/http';
import { buildApplicantDetailsMap } from '@/lib/matchPasses';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tournament = await prisma.tournament.findUnique({
      where: { id },
      select: { id: true, teamSize: true },
    });

    if (!tournament) {
      return fail('RESOURCE_NOT_FOUND', 'Tournament not found', 404);
    }

    const registrations = await prisma.tournamentRegistration.findMany({
      where: {
        tournamentId: id,
        status: { not: 'PENDING_PAYMENT' },
      },
      orderBy: { createdAt: 'desc' },
    });

    const memberIds: string[] = [];
    for (const r of registrations) {
      if (r.userId) memberIds.push(r.userId);
      if (Array.isArray(r.membersJson)) {
        for (const m of r.membersJson as Array<{ userId?: string }>) {
          if (m?.userId) memberIds.push(m.userId);
        }
      }
    }
    const detailsMap = await buildApplicantDetailsMap(memberIds);

    return ok(
      registrations.map((r) => ({
        id: r.id,
        tournamentId: r.tournamentId,
        userId: r.userId,
        name: r.teamName,
        teamName: r.teamName,
        captain: r.captainName,
        captainName: r.captainName,
        phone: r.contactPhone,
        contactEmail: r.contactEmail,
        membersJson: Array.isArray(r.membersJson)
          ? (r.membersJson as Array<Record<string, unknown>>).map((m) => {
              const det = typeof m?.userId === 'string' ? detailsMap.get(m.userId) : undefined;
              return {
                ...m,
                age: det?.age ?? m.age ?? null,
                gender: det?.gender ?? m.gender ?? null,
                skillLevel: det?.skillLevel ?? m.skillLevel ?? null,
                stats: det?.stats ?? null,
              };
            })
          : [],
        notes: r.notes,
        paymentStatus: r.paymentStatus,
        members:
          Array.isArray(r.membersJson) && r.membersJson.length > 0
            ? r.membersJson.length
            : tournament.teamSize,
        status: r.status,
        createdAt: toEpoch(r.createdAt),
      }))
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
