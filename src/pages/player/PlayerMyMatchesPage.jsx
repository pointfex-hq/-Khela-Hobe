import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faClock,
  faUsers,
  faTicket,
  faArrowRight,
  faCheckCircle,
  faQrcode,
  faCopy,
} from '@fortawesome/free-solid-svg-icons';
import { matchService } from '../../services/endpoints/matchService';
import { useAppStore } from '../../store/useAppStore';
import { useAuth } from '../../hooks/useAuth';
import { ROUTES } from '../../constants/routes';
import Button from '../../components/common/Button';
import Modal from '../../components/modals/Modal';
import QrCodeCanvas from '../../components/common/QrCodeCanvas';
import LoadingSpinner from '../../components/feedback/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { formatDateTimeDhaka, toDate } from '../../utils/formatters';
import toast from 'react-hot-toast';

export const PlayerMyMatchesPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('upcoming');
  const storeMyMatches = useAppStore((s) => s.myMatches);
  const storeMyPasses = useAppStore((s) => s.myPasses);
  const storeUserId = useAppStore((s) => s.myMatchesUserId);
  const storeLoading = useAppStore((s) => s.myMatchesLoading);
  const fetchMyMatches = useAppStore((s) => s.fetchMyMatches);
  const [selectedPass, setSelectedPass] = useState(null);

  const matches = user?.id && storeUserId === user.id ? storeMyMatches : [];
  const passesByMatch = user?.id && storeUserId === user.id ? storeMyPasses : {};
  const loading = storeLoading && matches.length === 0;

  const loadMyMatches = async (force = false) => {
    if (!user?.id) return;
    await fetchMyMatches(user.id, { force });
  };

  useEffect(() => {
    loadMyMatches(false);
  }, [user?.id, fetchMyMatches]);

  const handleWithdraw = async (matchId) => {
    try {
      const res = await matchService.leaveMatch(matchId);
      toast.success(res.message || 'Slot cancelled');
      await loadMyMatches(true);
    } catch {
      toast.error('Failed to release slot');
    }
  };

  const now = Date.now();
  const getEndMs = (m) => m.endTimeMs ?? toDate(m.endTime)?.getTime() ?? toDate(m.startTime)?.getTime() ?? null;
  const isPastMatch = (m) => {
    if (m.state === 'completed' || m.state === 'cancelled') return true;
    const endMs = getEndMs(m);
    return endMs !== null ? endMs < now : false;
  };
  const upcomingMatches = matches.filter((m) => !isPastMatch(m));
  const activePassMatches = upcomingMatches.filter((m) => Boolean(passesByMatch[m.id]));
  const pastMatches = matches.filter((m) => isPastMatch(m));

  const visibleMatches =
    activeTab === 'joined'
      ? activePassMatches
      : activeTab === 'past'
        ? pastMatches
        : upcomingMatches;

  const tabs = [
    { id: 'upcoming', label: `Upcoming Matches (${upcomingMatches.length})` },
    { id: 'joined', label: `Active Passes (${activePassMatches.length})` },
    { id: 'past', label: `Match History (${pastMatches.length})` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg font-bold text-light-on-surface dark:text-dark-on-surface tracking-tight">
            My Matches
          </h1>
          <p className="font-body text-body-md text-light-muted dark:text-dark-muted mt-1">
            Review your confirmed pitch reservations, one-time passes, and participation archive.
          </p>
        </div>

        <Link to={ROUTES.EXPLORE_MATCHES}>
          <Button variant="primary" size="md" icon={faArrowRight} iconPosition="right">
            Find New Match
          </Button>
        </Link>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none border-b border-light-border dark:border-dark-border">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 font-label text-sm font-semibold transition-colors relative whitespace-nowrap ${
                isActive
                  ? 'text-primary'
                  : 'text-light-muted dark:text-dark-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t" />
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner size="lg" message="Loading your matches..." />
        </div>
      ) : visibleMatches.length === 0 ? (
        <EmptyState
          icon={faTicket}
          title="No matches in this tab"
          description={
            activeTab === 'past'
              ? 'Your completed and past matches will appear here.'
              : 'Join an upcoming Quick Match to receive your one-time gate pass.'
          }
          actionLabel="Explore Matches"
          onAction={() => navigate(ROUTES.EXPLORE_MATCHES)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {visibleMatches.map((match, idx) => {
            const pass = passesByMatch[match.id];
            return (
              <article
                key={match.id + idx}
                className="rounded-lg bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5 shadow-sm hover:border-primary transition-colors"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated text-primary font-label text-label-sm font-semibold">
                      {match.sport}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-label-sm font-bold flex items-center gap-1 ${
                        activeTab === 'past'
                          ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated text-light-muted dark:text-dark-muted'
                          : 'bg-success text-on-success'
                      }`}
                    >
                      <FontAwesomeIcon icon={faCheckCircle} className="text-xs" />
                      <span>{match.status === 'CANCELLED' ? 'Cancelled' : activeTab === 'past' ? 'Ended' : 'Confirmed Slot'}</span>
                    </span>
                  </div>

                  <div>
                    <Link to={`/matches/${match.id}`}>
                      <h3 className="font-headline text-xl font-bold text-light-on-surface dark:text-dark-on-surface hover:text-primary transition-colors">
                        {match.title}
                      </h3>
                    </Link>
                    <p className="font-body text-sm text-light-muted dark:text-dark-muted mt-1">
                      {match.venue} • {match.area}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 pt-2 border-t border-light-border dark:border-dark-border text-xs text-light-muted dark:text-dark-muted">
                    <div className="flex items-center gap-2">
                      <FontAwesomeIcon icon={faClock} className="text-primary" />
                      <span className="tabular-nums font-medium text-light-on-surface dark:text-dark-on-surface">
                        {match.schedule}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <FontAwesomeIcon icon={faUsers} className="text-primary" />
                      <span className="tabular-nums">
                        {match.filledSlots} / {match.totalSlots} players confirmed • {match.skillLevel}
                      </span>
                    </div>
                  </div>
                </div>

                <footer className="pt-3 border-t border-light-border dark:border-dark-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {pass ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={faQrcode}
                        onClick={() => setSelectedPass(pass)}
                      >
                        One-Time Pass ({pass.passCode})
                      </Button>
                    ) : null}
                    <Link to={`/matches/${match.id}`}>
                      <Button variant="tertiary" size="sm">
                        Details
                      </Button>
                    </Link>
                  </div>

                  {activeTab !== 'past' && (
                    <button
                      type="button"
                      onClick={() => handleWithdraw(match.id)}
                      className="font-label text-xs text-error hover:underline"
                    >
                      Withdraw
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={Boolean(selectedPass)}
        onClose={() => setSelectedPass(null)}
        title={selectedPass ? `Quick Match Pass — ${selectedPass.matchTitle}` : 'Quick Match Pass'}
        maxWidth="max-w-sm"
      >
        {selectedPass && (
          <div className="flex flex-col items-center text-center gap-4 py-2">
            <span
              className={`px-3 py-1 rounded-full font-label text-xs font-bold ${
                selectedPass.checkedIn ? 'bg-success text-on-success' : 'bg-warning/20 text-warning'
              }`}
            >
              {selectedPass.checkedIn ? 'Checked In & Confirmed' : 'Active One-Time Pass'}
            </span>

            <div className="p-3 rounded-lg bg-white shadow-sm">
              <QrCodeCanvas
                value={selectedPass.qrPayload}
                size={148}
                alt={`QR code for ${selectedPass.passToken}`}
              />
            </div>

            <div className="w-full p-3 rounded-md bg-light-background dark:bg-dark-background border border-light-border dark:border-dark-border flex items-center justify-between gap-2">
              <div className="text-left">
                <span className="block text-[10px] font-label uppercase text-light-muted dark:text-dark-muted">
                  Secret OTP ({selectedPass.passToken})
                </span>
                <strong className="font-mono text-2xl tracking-widest text-primary">
                  {selectedPass.passCode}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(selectedPass.passCode);
                  toast.success(`Copied OTP: ${selectedPass.passCode}`);
                }}
                className="px-3 py-1.5 rounded border border-light-border dark:border-dark-border hover:border-primary text-xs font-label font-semibold flex items-center gap-1"
              >
                <FontAwesomeIcon icon={faCopy} />
                <span>Copy</span>
              </button>
            </div>

            <p className="text-xs text-light-muted dark:text-dark-muted">
              Valid until {formatDateTimeDhaka(selectedPass.endTime)}. Once the match ends, this pass vanishes automatically.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default PlayerMyMatchesPage;
