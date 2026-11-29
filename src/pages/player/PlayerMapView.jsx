import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLocationCrosshairs, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { matchService } from '../../services/endpoints/matchService';
import { useAppStore } from '../../store/useAppStore';
import { useAuth } from '../../hooks/useAuth';
import { isUserEligibleForMatch, needsProfileZoneCompletion } from '../../utils/matchEligibility';
import { ROUTES } from '../../constants/routes';
import MapView from '../../components/common/MapView';
import Button from '../../components/common/Button';
import toast from 'react-hot-toast';

export const PlayerMapView = () => {
  const { user } = useAuth();
  const showZonePrompt = needsProfileZoneCompletion(user);
  const rawMatches = useAppStore((s) => s.matches);
  const fetchMatches = useAppStore((s) => s.fetchMatches);
  const detectUserLocation = useAppStore((s) => s.detectUserLocation);
  const matches = React.useMemo(
    () => (rawMatches || []).filter((m) => isUserEligibleForMatch(user, m).eligible),
    [rawMatches, user]
  );

  useEffect(() => {
    fetchMatches({ force: Boolean(user?.gender || user?.age) });
    detectUserLocation();
  }, [fetchMatches, detectUserLocation, user?.gender, user?.age]);

  const handleSearchThisArea = async () => {
    await fetchMatches({ force: true });
    toast.success('Refreshed nearby matches.');
  };

  const handleJoinMatch = async (match) => {
    try {
      const res = await matchService.joinMatch(match.id);
      toast.success(res.message || 'Action completed');
    } catch (err) {
      toast.error(err?.message || 'Failed to reserve match slot');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Map Header (Reference lines 302-311 in UIUX/map_view/code.html) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md font-bold text-light-on-surface dark:text-dark-on-surface">
            Nearby Match Map
          </h1>
          <p className="font-body text-body-sm text-light-muted dark:text-dark-muted">
            Showing approximate venue zones in Dhaka &amp; Gazipur. Residential addresses are never shown.
          </p>
        </div>

        <Button
          variant="tertiary"
          size="md"
          icon={faLocationCrosshairs}
          onClick={(e) => {
            if (e) e.preventDefault();
            handleSearchThisArea();
          }}
          className="self-start sm:self-auto border-light-border dark:border-dark-border"
        >
          Search This Area
        </Button>
      </div>

      {/* New User Zone / Profile Prompt */}
      {showZonePrompt && (
        <div className="p-3.5 sm:p-4 rounded-lg bg-amber-500/10 border border-amber-600/35 dark:bg-warning/10 dark:border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <FontAwesomeIcon icon={faLocationDot} className="text-warning text-sm mt-0.5 shrink-0" />
            <div>
              <p className="font-headline font-bold text-light-on-surface dark:text-dark-on-surface">
                Set your home zone &amp; profile details to view nearest matches
              </p>
              <p className="font-body text-light-muted dark:text-dark-muted mt-0.5">
                Update your Area/Zone, City, Gender, and Date of Birth for accurate nearest-match filtering.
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

      {/* Map Viewport and Selected Match Preview */}
      <MapView
        matches={matches}
        onJoinMatch={handleJoinMatch}
      />
    </div>
  );
};

export default PlayerMapView;
