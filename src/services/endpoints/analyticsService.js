import apiClient from '../api/apiClient';
import { unwrapEnvelope } from '../../utils/dtoMappers';

export const analyticsService = {
  getOrganizerAnalytics: async (timeRange = '7d') => {
    try {
      const response = await apiClient.get('/analytics/organizer', { params: { range: timeRange } });
      return { success: true, data: unwrapEnvelope(response) };
    } catch {
      return {
        success: false,
        data: {
          attendanceTrend: [],
          sportBreakdown: [],
          kpis: {},
        },
      };
    }
  },

  getPlayerAnalytics: async () => {
    const response = await apiClient.get('/analytics/player');
    return { success: true, data: unwrapEnvelope(response) };
  },
};

export default analyticsService;
