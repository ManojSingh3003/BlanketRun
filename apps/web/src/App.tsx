import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  haversineDistanceKm,
  type SnapshotResponse,
  type UserRole,
} from '@blanketrun/shared';
import './styles/tokens.css';
import { AlertBanner } from './components/ui/AlertBanner';
import { Badge } from './components/ui/Badge';
import { Button } from './components/ui/Button';
import { SkipLink } from './components/ui/SkipLink';
import { InventoryBoard } from './features/inventory/InventoryBoard';
import { LedgerPanel } from './features/ledger/LedgerPanel';
import { RaceDemoPanel } from './features/race-demo/RaceDemoPanel';
import { ReliefMap } from './features/map/ReliefMap';
import { RerouteBanner } from './features/reroute/RerouteBanner';
import { ClaimsPanel } from './features/claims/ClaimsPanel';
import { ShelterBoard } from './features/shelters/ShelterBoard';
import { ApiError, fetchSnapshot, resetDemoState } from './lib/apiClient';

const POLL_INTERVAL_MS = 5000;

const ROLES: readonly UserRole[] = ['VOLUNTEER', 'COORDINATOR', 'SHELTER'];

const DEMO_ACTOR_BY_ROLE: Record<UserRole, { id: string; name: string }> = {
  VOLUNTEER: { id: 'vol-aria', name: 'Aria (Volunteer)' },
  COORDINATOR: { id: 'coord-ops', name: 'Ops Coordinator' },
  SHELTER: { id: 'shelter-admin', name: 'Shelter Desk' },
};

const EMPTY_SNAPSHOT: SnapshotResponse = {
  collectionPoints: [],
  bundles: [],
  shelterRequests: [],
  claims: [],
  rerouteSuggestions: [],
  ledger: [],
};

export interface Member3MountSlots {
  rerouteBanner?: ReactNode;
  claimsPanel?: ReactNode;
  raceDemoPanel?: ReactNode;
  ledgerPanel?: ReactNode;
}

export interface AppProps {
  /** Optional mount slots for Member 3 feature panels once merged */
  slots?: Member3MountSlots;
}

export function App({ slots }: AppProps) {
  const [snapshot, setSnapshot] = useState<SnapshotResponse>(EMPTY_SNAPSHOT);
  const [role, setRole] = useState<UserRole>('VOLUNTEER');
  const [selectedCpId, setSelectedCpId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [resetting, setResetting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const inFlightRef = useRef<boolean>(false);

  const refreshSnapshot = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    try {
      const next = await fetchSnapshot();
      setSnapshot(next);
      setErrorMessage(null);
      setLastSyncedAt(new Date().toLocaleTimeString());
      setSelectedCpId((prev) => {
        if (prev && next.collectionPoints.some((cp) => cp.cpId === prev)) {
          return prev;
        }
        return next.collectionPoints[0]?.cpId ?? null;
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(`${err.code}: ${err.message}`);
      } else {
        setErrorMessage(
          'Unable to reach the BlanketRun API. Verify the backend server is running.',
        );
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  // Initial fetch + visibility-aware polling (pauses when tab is hidden)
  useEffect(() => {
    void refreshSnapshot();

    let timerId: number | null = null;

    const startPolling = () => {
      if (timerId !== null) return;
      timerId = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void refreshSnapshot();
        }
      }, POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshSnapshot();
        startPolling();
      } else {
        stopPolling();
      }
    };

    if (document.visibilityState === 'visible') {
      startPolling();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshSnapshot]);

  async function handleResetSeedData() {
    setResetting(true);
    setConflictBanner(null);
    try {
      const fresh = await resetDemoState(role);
      setSnapshot(fresh);
      setErrorMessage(null);
      setLastSyncedAt(new Date().toLocaleTimeString());
      setSelectedCpId(fresh.collectionPoints[0]?.cpId ?? null);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(`Reset failed (${err.code}): ${err.message}`);
      } else {
        setErrorMessage('Reset failed. Could not reach the BlanketRun API.');
      }
    } finally {
      setResetting(false);
    }
  }

  const activeCp = useMemo(() => {
    return (
      snapshot.collectionPoints.find((cp) => cp.cpId === selectedCpId) ??
      snapshot.collectionPoints[0] ??
      null
    );
  }, [snapshot.collectionPoints, selectedCpId]);

  const distanceKmByRequestId = useMemo(() => {
    if (!activeCp) return undefined;
    const map: Record<string, number> = {};
    for (const req of snapshot.shelterRequests) {
      map[req.requestId] = haversineDistanceKm(activeCp, req);
    }
    return map;
  }, [activeCp, snapshot.shelterRequests]);

  const activeActor = DEMO_ACTOR_BY_ROLE[role];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <SkipLink targetId="main-content" />

      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                BlanketRun
              </h1>
              <Badge tone="info">Winter Relief Coordination</Badge>
            </div>
            <p className="text-xs text-slate-600">
              {lastSyncedAt
                ? `Last synced at ${lastSyncedAt} · Visibility-aware polling active`
                : 'Connecting to live inventory snapshot...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Active user role"
              className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1"
            >
              {ROLES.map((itemRole) => {
                const isActive = role === itemRole;
                return (
                  <Button
                    key={itemRole}
                    variant={isActive ? 'primary' : 'secondary'}
                    onClick={() => setRole(itemRole)}
                    aria-pressed={isActive}
                    className="border-0 px-3 py-1.5 text-xs"
                  >
                    {itemRole}
                  </Button>
                );
              })}
            </div>

            <Button
              variant="secondary"
              onClick={() => void refreshSnapshot()}
              disabled={loading}
            >
              Refresh
            </Button>

            <Button
              variant="danger"
              onClick={() => void handleResetSeedData()}
              disabled={resetting}
              aria-busy={resetting}
            >
              {resetting ? 'Resetting...' : 'Reset Seed Data'}
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl space-y-4 p-4">
        {errorMessage && (
          <AlertBanner
            tone="error"
            title="API Connection Issue"
            onDismiss={() => setErrorMessage(null)}
            action={
              <Button variant="secondary" onClick={() => void refreshSnapshot()}>
                Retry
              </Button>
            }
          >
            {errorMessage}
          </AlertBanner>
        )}

        {conflictBanner && (
          <AlertBanner
            tone="conflict"
            title="409 Conflict — CONFLICT_STALE_VERSION"
            onDismiss={() => setConflictBanner(null)}
          >
            {conflictBanner}
          </AlertBanner>
        )}

        {/* Member 3 Mount Slot 1: RerouteBanner */}
        <div data-slot="reroute-banner">
          {slots?.rerouteBanner ?? (
            <RerouteBanner
              rerouteSuggestions={snapshot.rerouteSuggestions}
              claims={snapshot.claims}
              shelterRequests={snapshot.shelterRequests}
              role={role}
              actorId={activeActor.id}
              onRefresh={refreshSnapshot}
              onConflict={setConflictBanner}
            />
          )}
        </div>

        {/* Member 2 Core Boards: CollectionPoints/StockBundles & ShelterRequests */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <InventoryBoard
            collectionPoints={snapshot.collectionPoints}
            bundles={snapshot.bundles}
            shelterRequests={snapshot.shelterRequests}
            role={role}
            volunteerId={activeActor.id}
            volunteerName={activeActor.name}
            selectedCpId={selectedCpId}
            loading={loading}
            onSelectCollectionPoint={setSelectedCpId}
            onRefresh={refreshSnapshot}
            onConflict={setConflictBanner}
          />

          <ShelterBoard
            shelterRequests={snapshot.shelterRequests}
            role={role}
            actorId={activeActor.id}
            loading={loading}
            onRefresh={refreshSnapshot}
            {...(distanceKmByRequestId ? { distanceKmByRequestId } : {})}
          />
        </div>

        {/* Member 2 Interactive Map */}
        <ReliefMap
          collectionPoints={snapshot.collectionPoints}
          shelterRequests={snapshot.shelterRequests}
          selectedCpId={selectedCpId}
          onSelectCollectionPoint={setSelectedCpId}
        />

        {/* Member 3 Mount Slots 2, 3, 4: ClaimsPanel, RaceDemoPanel, LedgerPanel */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div data-slot="claims-panel">
            {slots?.claimsPanel ?? (
              <ClaimsPanel
                claims={snapshot.claims}
                collectionPoints={snapshot.collectionPoints}
                bundles={snapshot.bundles}
                shelterRequests={snapshot.shelterRequests}
                role={role}
                actorId={activeActor.id}
                loading={loading}
                onRefresh={refreshSnapshot}
                onConflict={setConflictBanner}
              />
            )}
          </div>

          <div data-slot="race-demo-panel">
            {slots?.raceDemoPanel ?? (
              <RaceDemoPanel
                bundles={snapshot.bundles}
                shelterRequests={snapshot.shelterRequests}
                role={role}
                onRefresh={refreshSnapshot}
              />
            )}
          </div>
        </div>

        <div data-slot="ledger-panel">
          {slots?.ledgerPanel ?? (
            <LedgerPanel ledger={snapshot.ledger} loading={loading} />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;