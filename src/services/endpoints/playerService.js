import apiClient from '../api/apiClient';
import { unwrapEnvelope, normalizeUser, normalizeMatch } from '../../utils/dtoMappers';

export const playerService = {
  getMyProfile: async () => {
    const response = await apiClient.get('/users/me');
    return { success: true, data: normalizeUser(unwrapEnvelope(response)) };
  },

  updateMyProfile: async (payload) => {
    const response = await apiClient.patch('/users/me', payload);
    return {
      success: true,
      data: normalizeUser(unwrapEnvelope(response)),
      message: 'Profile updated successfully.',
    };
  },

  getPlayerStats: async (userId) => {
    if (!userId) {
      return {
        data: {
          matchesPlayed: 0,
          matchesOrganized: 0,
          upcomingCount: 0,
          showUpRate: 100,
          reputation: 100,
          weeklyTrend: [],
          sportBreakdown: [],
        },
      };
    }
    try {
      const response = await apiClient.get('/analytics/player');
      const stats = unwrapEnvelope(response) || {};
      return {
        data: {
          matchesPlayed: stats.matchesPlayed ?? 0,
          matchesOrganized: stats.matchesOrganized ?? 0,
          upcomingCount: stats.upcomingCount ?? 0,
          showUpRate: stats.showUpRate ?? 100,
          reputation: stats.reputation ?? 100,
          ratingAverage: stats.ratingAverage ?? null,
          ratingCount: stats.ratingCount ?? 0,
          weeklyTrend: Array.isArray(stats.weeklyTrend) ? stats.weeklyTrend : [],
          sportBreakdown: Array.isArray(stats.sportBreakdown) ? stats.sportBreakdown : [],
        },
      };
    } catch {
      const response = await apiClient.get(`/users/${userId}/matches`);
      const pageData = unwrapEnvelope(response);
      const list = Array.isArray(pageData?.content) ? pageData.content : [];
      const total = pageData?.totalElements ?? list.length;
      const organized = list.filter((m) => m.organizer?.id === userId || m.organizerId === userId).length;
      return {
        data: {
          matchesPlayed: total,
          matchesOrganized: organized,
          upcomingCount: 0,
          showUpRate: 100,
          reputation: 100,
          weeklyTrend: [],
          sportBreakdown: [],
        },
      };
    }
  },

  getPlayerUpcomingSchedule: async (userId) => {
    if (!userId) return { data: [] };

    const response = await apiClient.get(`/users/${userId}/matches`, { params: { page: 0, size: 10 } });
    const pageData = unwrapEnvelope(response);
    const list = Array.isArray(pageData?.content)
      ? pageData.content.map(normalizeMatch)
      : Array.isArray(pageData)
        ? pageData.map(normalizeMatch)
        : [];

    return {
      data: list.map((m) => ({
        id: m.id,
        title: m.title,
        sport: m.sport,
        schedule: m.schedule || m.time || 'Upcoming',
        role: m.organizer?.id === userId ? 'Organizer' : 'Participant',
        status: m.status === 'OPEN' || m.status === 'FULL' ? 'Joined' : m.status,
      })),
    };
  },
};

export default playerService;
