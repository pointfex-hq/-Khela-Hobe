import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import apiClient from '../services/api/apiClient';
import { unwrapEnvelope, normalizeMatch, normalizeSport } from '../utils/dtoMappers';

const MATCHES_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes client TTL
const SPORTS_CACHE_TTL_MS = 5 * 60 * 1000;  // 5 minutes client TTL
const LOCATIONS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes client TTL
const TOURNAMENTS_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes client TTL
const MY_MATCHES_CACHE_TTL_MS = 60 * 1000; // 1 minute client TTL
const STATS_CACHE_TTL_MS = 60 * 1000; // 1 minute client TTL

export const useAppStore = create(
  persist(
    (set, get) => ({
      // Cached User Profile (browser storage + in-memory)
      cachedUser: null,
      userCachedAt: null,

      // Sports Catalog
      sports: [],
      sportsFetchedAt: null,
      sportsLoading: false,

      // Bangladesh Zones & Venues
      zones: [],
      venues: [],
      locationsFetchedAt: null,
      locationsLoading: false,

      // Matches Pool (used for client-side search, filter, and sorting without extra DB fetches)
      matches: [],
      matchesFetchedAt: null,
      matchesLoading: false,
      matchesVersion: 0,

      // Public Tournaments Cache
      tournaments: [],
      tournamentsFetchedAt: null,
      tournamentsLoading: false,

      // Player My Matches & One-Time Passes Cache
      myMatches: [],
      myPasses: {},
      myMatchesUserId: null,
      myMatchesFetchedAt: null,
      myMatchesLoading: false,

      // Player Home/Dashboard Analytics Cache
      playerStats: null,
      playerStatsUserId: null,
      playerStatsFetchedAt: null,

      // User Geolocation (for area-first discovery & distance sorting)
      userLocation: null, // { lat, lng, updatedAt }
      locationPermissionState: 'idle', // 'idle' | 'granted' | 'denied' | 'unsupported'

      // Admin Workspace Preview Role ('ADMIN' | 'PLAYER' | 'ORGANIZER')
      adminPreviewRole: 'ADMIN',
      setAdminPreviewRole: (previewRole) =>
        set({ adminPreviewRole: previewRole || 'ADMIN' }),

      setCachedUser: (user) =>
        set({
          cachedUser: user || null,
          userCachedAt: user ? Date.now() : null,
        }),

      clearCachedUser: () =>
        set({
          cachedUser: null,
          userCachedAt: null,
        }),

      fetchSports: async ({ force = false } = {}) => {
        const { sports, sportsFetchedAt, sportsLoading } = get();
        if (
          !force &&
          sports.length > 0 &&
          sportsFetchedAt &&
          Date.now() - sportsFetchedAt < SPORTS_CACHE_TTL_MS
        ) {
          return sports;
        }
        if (sportsLoading && !force) return sports;

        set({ sportsLoading: true });
        try {
          const response = await apiClient.get('/sports');
          const raw = unwrapEnvelope(response);
          const list = Array.isArray(raw) ? raw.map(normalizeSport) : [];
          set({
            sports: list,
            sportsFetchedAt: Date.now(),
            sportsLoading: false,
          });
          return list;
        } catch {
          set({ sportsLoading: false });
          return get().sports;
        }
      },

      invalidateSports: async () => {
        set({ sportsFetchedAt: null });
        return get().fetchSports({ force: true });
      },

      fetchLocations: async ({ force = false } = {}) => {
        const { zones, venues, locationsFetchedAt, locationsLoading } = get();
        if (
          !force &&
          zones.length > 0 &&
          locationsFetchedAt &&
          Date.now() - locationsFetchedAt < LOCATIONS_CACHE_TTL_MS
        ) {
          return { zones, venues };
        }
        if (locationsLoading && !force) return { zones, venues };

        set({ locationsLoading: true });
        try {
          const response = await apiClient.get('/locations');
          const raw = unwrapEnvelope(response) || {};
          const nextZones = Array.isArray(raw.zones) ? raw.zones : [];
          const nextVenues = Array.isArray(raw.venues) ? raw.venues : [];
          set({
            zones: nextZones,
            venues: nextVenues,
            locationsFetchedAt: Date.now(),
            locationsLoading: false,
          });
          return { zones: nextZones, venues: nextVenues };
        } catch {
          set({ locationsLoading: false });
          return { zones: get().zones, venues: get().venues };
        }
      },

      invalidateLocations: async () => {
        set({ locationsFetchedAt: null });
        return get().fetchLocations({ force: true });
      },

      fetchMatches: async ({ force = false } = {}) => {
        const { matches, matchesFetchedAt, matchesLoading } = get();
        if (
          !force &&
          matches.length > 0 &&
          matchesFetchedAt &&
          Date.now() - matchesFetchedAt < MATCHES_CACHE_TTL_MS
        ) {
          return matches;
        }
        if (matchesLoading && !force) return matches;

        set({ matchesLoading: true });
        try {
          const response = await apiClient.get('/matches', {
            params: { page: 0, size: 24 },
          });
          const pageData = unwrapEnvelope(response);
          const rawList = Array.isArray(pageData?.content)
            ? pageData.content
            : Array.isArray(pageData)
              ? pageData
              : [];
          const list = rawList.map(normalizeMatch);
          set((state) => ({
            matches: list,
            matchesFetchedAt: Date.now(),
            matchesLoading: false,
            matchesVersion: state.matchesVersion + 1,
          }));
          return list;
        } catch {
          set({ matchesLoading: false });
          return get().matches;
        }
      },

      upsertMatchInCache: (matchDto) => {
        if (!matchDto?.id) return;
        set((state) => {
          const exists = state.matches.some((m) => m.id === matchDto.id);
          const nextMatches = exists
            ? state.matches.map((m) => (m.id === matchDto.id ? { ...m, ...matchDto } : m))
            : [matchDto, ...state.matches];
          const nextMyMatches = state.myMatches.map((m) =>
            m.id === matchDto.id ? { ...m, ...matchDto } : m
          );
          return {
            matches: nextMatches,
            myMatches: nextMyMatches,
            matchesFetchedAt: Date.now(),
            matchesVersion: state.matchesVersion + 1,
          };
        });
      },

      removeMatchFromCache: (matchId) => {
        if (!matchId) return;
        set((state) => ({
          matches: state.matches.filter((m) => m.id !== matchId),
          myMatches: state.myMatches.filter((m) => m.id !== matchId),
          matchesVersion: state.matchesVersion + 1,
        }));
      },

      updateMatchJoinStateInCache: (
        matchId,
        { viewerHasJoined, viewerHasApplied, viewerJoinState, deltaSlots = 0 }
      ) => {
        if (!matchId) return;
        set((state) => {
          const applyPatch = (m) => {
            if (m.id !== matchId) return m;
            const nextFilled = Math.max(
              0,
              Math.min(m.totalSlots || 999, (m.filledSlots ?? 0) + deltaSlots)
            );
            return {
              ...m,
              filledSlots: nextFilled,
              availableSlots: Math.max(0, (m.totalSlots || 0) - nextFilled),
              ...(typeof viewerHasJoined === 'boolean' ? { viewerHasJoined } : {}),
              ...(typeof viewerHasApplied === 'boolean' ? { viewerHasApplied } : {}),
              ...(viewerJoinState ? { viewerJoinState } : {}),
            };
          };
          return {
            matches: state.matches.map(applyPatch),
            myMatches: state.myMatches.map(applyPatch),
            matchesVersion: state.matchesVersion + 1,
          };
        });
      },

      invalidateMatches: async ({ refetch = true } = {}) => {
        set({
          matchesFetchedAt: null,
          myMatchesFetchedAt: null,
          playerStatsFetchedAt: null,
        });
        if (refetch) {
          return get().fetchMatches({ force: true });
        }
        return get().matches;
      },

      fetchTournaments: async ({ force = false } = {}) => {
        const { tournaments, tournamentsFetchedAt, tournamentsLoading } = get();
        if (
          !force &&
          tournaments.length > 0 &&
          tournamentsFetchedAt &&
          Date.now() - tournamentsFetchedAt < TOURNAMENTS_CACHE_TTL_MS
        ) {
          return tournaments;
        }
        if (tournamentsLoading && !force) return tournaments;

        set({ tournamentsLoading: true });
        try {
          const response = await apiClient.get('/events', { params: { page: 0, size: 12 } });
          const raw = unwrapEnvelope(response);
          const list = Array.isArray(raw?.content) ? raw.content : Array.isArray(raw) ? raw : [];
          set({
            tournaments: list,
            tournamentsFetchedAt: Date.now(),
            tournamentsLoading: false,
          });
          return list;
        } catch {
          set({ tournamentsLoading: false });
          return get().tournaments;
        }
      },

      invalidateTournaments: async () => {
        set({ tournamentsFetchedAt: null });
        return get().fetchTournaments({ force: true });
      },

      fetchMyMatches: async (userId, { force = false } = {}) => {
        if (!userId) return { matches: [], passes: {} };
        const { myMatches, myPasses, myMatchesFetchedAt, myMatchesLoading, myMatchesUserId } = get();
        if (
          !force &&
          myMatchesUserId === userId &&
          myMatchesFetchedAt &&
          Date.now() - myMatchesFetchedAt < MY_MATCHES_CACHE_TTL_MS
        ) {
          return { matches: myMatches, passes: myPasses };
        }
        if (myMatchesLoading && !force && myMatchesUserId === userId) {
          return { matches: myMatches, passes: myPasses };
        }

        set({ myMatchesLoading: true, myMatchesUserId: userId });
        try {
          const [matchesRes, passesRes] = await Promise.all([
            apiClient.get(`/users/${userId}/matches`, { params: { page: 0, size: 50 } }),
            apiClient.get('/matches/passes/my').catch(() => ({ data: { data: [] } })),
          ]);
          const payload = unwrapEnvelope(matchesRes);
          const list = Array.isArray(payload?.content)
            ? payload.content.map(normalizeMatch)
            : Array.isArray(payload)
              ? payload.map(normalizeMatch)
              : [];
          const passesRaw = unwrapEnvelope(passesRes);
          const passMap = {};
          for (const p of Array.isArray(passesRaw) ? passesRaw : []) {
            passMap[p.matchId] = p;
          }
          set({
            myMatches: list,
            myPasses: passMap,
            myMatchesUserId: userId,
            myMatchesFetchedAt: Date.now(),
            myMatchesLoading: false,
          });
          return { matches: list, passes: passMap };
        } catch {
          set({ myMatchesLoading: false });
          return { matches: get().myMatches, passes: get().myPasses };
        }
      },

      fetchPlayerStats: async (userId, { force = false } = {}) => {
        if (!userId) return null;
        const { playerStats, playerStatsUserId, playerStatsFetchedAt } = get();
        if (
          !force &&
          playerStats &&
          playerStatsUserId === userId &&
          playerStatsFetchedAt &&
          Date.now() - playerStatsFetchedAt < STATS_CACHE_TTL_MS
        ) {
          return playerStats;
        }
        try {
          const response = await apiClient.get('/analytics/player');
          const stats = unwrapEnvelope(response);
          if (stats) {
            set({
              playerStats: stats,
              playerStatsUserId: userId,
              playerStatsFetchedAt: Date.now(),
            });
          }
          return stats;
        } catch {
          return get().playerStats;
        }
      },

      setUserLocation: (coords) =>
        set({
          userLocation: coords ? { ...coords, updatedAt: Date.now() } : null,
          locationPermissionState: coords ? 'granted' : get().locationPermissionState,
        }),

      detectUserLocation: ({ force = false } = {}) =>
        new Promise((resolve) => {
          const existing = get().userLocation;
          if (!force && existing && Date.now() - existing.updatedAt < 10 * 60_000) {
            resolve(existing);
            return;
          }

          if (typeof navigator === 'undefined' || !navigator.geolocation) {
            set({ locationPermissionState: 'unsupported' });
            resolve(null);
            return;
          }

          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const loc = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                updatedAt: Date.now(),
              };
              set({ userLocation: loc, locationPermissionState: 'granted' });
              resolve(loc);
            },
            () => {
              set({ locationPermissionState: 'denied' });
              resolve(null);
            },
            { enableHighAccuracy: false, timeout: 7000, maximumAge: 300_000 }
          );
        }),
    }),
    {
      name: 'khela-hobe-app-cache',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        cachedUser: state.cachedUser,
        userCachedAt: state.userCachedAt,
        sports: state.sports,
        sportsFetchedAt: state.sportsFetchedAt,
        zones: state.zones,
        venues: state.venues,
        locationsFetchedAt: state.locationsFetchedAt,
        matches: state.matches,
        matchesFetchedAt: state.matchesFetchedAt,
        tournaments: state.tournaments,
        tournamentsFetchedAt: state.tournamentsFetchedAt,
        myMatches: state.myMatches,
        myPasses: state.myPasses,
        myMatchesUserId: state.myMatchesUserId,
        myMatchesFetchedAt: state.myMatchesFetchedAt,
        playerStats: state.playerStats,
        playerStatsUserId: state.playerStatsUserId,
        playerStatsFetchedAt: state.playerStatsFetchedAt,
        userLocation: state.userLocation,
        adminPreviewRole: state.adminPreviewRole,
      }),
    }
  )
);

export default useAppStore;
