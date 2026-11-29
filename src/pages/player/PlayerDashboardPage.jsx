import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faFutbol,
  faStar,
  faTicket,
  faArrowRight,
  faClock,
  faLocationDot,
} from '@fortawesome/free-solid-svg-icons';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../../hooks/useAuth';
import StatCard from '../../components/cards/StatCard';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import { matchService } from '../../services/endpoints/matchService';
import { useAppStore } from '../../store/useAppStore';
import { needsProfileZoneCompletion } from '../../utils/matchEligibility';
import { ROUTES } from '../../constants/routes';

export const PlayerDashboardPage = () => {
  const { user } = useAuth();
  const [upcomingMatches, setUpcomingMatches] = useState([]);
  const cachedStats = useAppStore((s) => s.playerStats);
  const fetchPlayerStats = useAppStore((s) => s.fetchPlayerStats);
  const stats = cachedStats || { matchesPlayed: 0, reputation: 100, weeklyTrend: [] };
  const showZonePrompt = needsProfileZoneCompletion(user);

  useEffect(() => {
    let active = true;
    Promise.all([
      matchService.getMatches({ size: 2 }).catch(() => ({ data: [] })),
      user?.id ? fetchPlayerStats(user.id).catch(() => null) : Promise.resolve(null),
    ]).then(([matchRes]) => {
      if (!active) return;
      setUpcomingMatches((matchRes.data || []).slice(0, 2));
    });
    return () => {
      active = false;
    };
  }, [user?.id, fetchPlayerStats]);

  return (
    <div className="flex flex-col gap-8">
      {/* Welcome Banner */}
      <div className="p-4 sm:p-8 rounded-xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6 shadow-sm">
        <div>
          <Badge variant="primary" size="sm" className="mb-2">
            Player Workspace
          </Badge>
          <h1 className="heading-4 sm:heading-3 font-headline font-bold text-light-on-surface dark:text-dark-on-surface">
            Welcome back, {user?.name || user?.fullName || 'Player'}
          </h1>
          <p className="body-4 text-light-muted dark:text-dark-muted mt-1">
            {user?.area || user?.city || 'Bangladesh'} • Skill: {user?.skillLevel || 'Intermediate'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link to={ROUTES.EXPLORE_MATCHES}>
            <Button variant="primary" size="md" icon={faArrowRight} iconPosition="right">
              Find New Match
            </Button>
          </Link>
        </div>
      </div>

      {/* New User Zone / Profile Prompt */}
      {showZonePrompt && (
        <div className="p-4 sm:p-5 rounded-xl bg-amber-500/10 border border-amber-600/35 dark:bg-warning/10 dark:border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FontAwesomeIcon icon={faLocationDot} className="text-warning text-lg mt-0.5 shrink-0" />
            <div>
              <h2 className="font-headline text-sm font-bold text-light-on-surface dark:text-dark-on-surface">
                Complete your profile to unlock zone &amp; nearest matches
              </h2>
              <p className="font-body text-xs text-light-muted dark:text-dark-muted mt-0.5">
                Add your home area/zone, gender, and Date of Birth so we can show nearest games in your zone and age/gender-matched fixtures.
              </p>
            </div>
          </div>
          <Link to={ROUTES.PLAYER_PROFILE_EDIT} className="shrink-0">
            <Button variant="primary" size="sm">
              Update Profile
            </Button>
          </Link>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          icon={faFutbol}
          value={stats.matchesPlayed || 0}
          label="Matches Played"
          subtext="Tracked on your account"
        />
        <StatCard
          icon={faStar}
          value={`${stats.showUpRate ?? 100}%`}
          label="Attendance Score"
          subtext={`Reputation: ${stats.reputation ?? 100}%`}
        />
        <StatCard
          icon={faTicket}
          value={stats.upcomingCount ?? upcomingMatches.length}
          label="Upcoming / Active"
          subtext="Available & joined games"
        />
      </div>

      {/* Player Activity Analytics */}
      <div className="p-4 sm:p-6 rounded-xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="title-1 font-headline font-bold text-light-on-surface dark:text-dark-on-surface">
              Weekly Match Activity Analytics
            </h2>
            <p className="font-body text-xs text-light-muted dark:text-dark-muted">
              Matches joined across the past 7 days
            </p>
          </div>
          <Badge variant="primary" size="sm">
            Organized: {stats.matchesOrganized ?? 0}
          </Badge>
        </div>

        <div className="h-44 w-full">
          {Array.isArray(stats.weeklyTrend) && stats.weeklyTrend.some((d) => d.matches > 0) ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.weeklyTrend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(155,170,162,0.18)" />
                <XAxis dataKey="label" tick={{ fill: '#56615D', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#56615D', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="matches" name="Matches" fill="#26865B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center rounded-lg bg-light-surface-elevated/60 dark:bg-dark-surface-elevated/40 border border-dashed border-light-border dark:border-dark-border text-xs font-body text-light-muted dark:text-dark-muted px-4 text-center">
              No matches recorded in the last 7 days yet. Join a local match to populate your weekly trend!
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Reserved Games */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="title-1 font-headline font-bold text-light-on-background dark:text-dark-on-background">
            Upcoming Matches
          </h2>
          <Link to={ROUTES.EXPLORE_MATCHES} className="font-label text-xs text-primary hover:underline">
            Browse all
          </Link>
        </div>

        {upcomingMatches.length === 0 ? (
          <div className="p-8 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border text-center text-sm text-light-muted dark:text-dark-muted">
            No upcoming matches found yet. Explore matches to join a game.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingMatches.map((m) => (
              <div
                key={m.id}
                className="p-5 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between">
                  <Badge variant="success" size="sm" hasDot>
                    {m.joinMode || 'Open'}
                  </Badge>
                  <span className="font-label text-xs font-semibold text-primary">
                    {m.sport}
                  </span>
                </div>

                <div>
                  <h3 className="font-headline text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                    {m.title}
                  </h3>
                  <div className="flex flex-col gap-1 text-xs text-light-muted dark:text-dark-muted font-body mt-2">
                    <div className="flex items-center gap-2">
                      <FontAwesomeIcon icon={faLocationDot} className="text-primary text-xs" />
                      <span>{m.venue}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <FontAwesomeIcon icon={faClock} className="text-primary text-xs" />
                      <span className="tabular-nums">{m.timeDisplay || m.schedule}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-light-border/60 dark:border-dark-border/60 flex items-center justify-between">
                  <span className="font-body text-xs text-light-muted dark:text-dark-muted">
                    Organizer: {m.organizer?.name || 'Organizer'}
                  </span>
                  <Link to={`/matches/${m.id}`}>
                    <Button variant="tertiary" size="sm">
                      View Details
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PlayerDashboardPage;
