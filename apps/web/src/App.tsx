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
import { ApiError, fetchHealth, fetchSnapshot, resetDemoState } from './lib/apiClient';

const POLL_INTERVAL_MS = 5000;

const ROLES: readonly UserRole[] = ['VOLUNTEER', 'COORDINATOR', 'SHELTER'];

const VOLUNTEER_PROFILES = [
  { id: 'vol-aria', name: 'Aria (Volunteer)' },
  { id: 'vol-kabir', name: 'Kabir (Volunteer)' },
  { id: 'vol-meera', name: 'Meera (Volunteer)' },
] as const;

const DEMO_ACTOR_BY_ROLE: Record<UserRole, { id: string; name: string }> = {
  VOLUNTEER: VOLUNTEER_PROFILES[0],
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
  const [volunteerId, setVolunteerId] = useState<string>(VOLUNTEER_PROFILES[0].id);
  const [selectedCpId, setSelectedCpId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [resetting, setResetting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [storageEngine, setStorageEngine] = useState<'dynamodb' | 'memory' | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);

  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    void fetchHealth()
      .then((res) => {
        if (res.storage) setStorageEngine(res.storage);
      })
      .catch(() => {
        // Snapshot error banner handles connectivity feedback
      });
  }, []);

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
      setResetNonce((n) => n + 1);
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

  const activeActor = useMemo(() => {
    if (role === 'VOLUNTEER') {
      return (
        VOLUNTEER_PROFILES.find((v) => v.id === volunteerId) ??
        VOLUNTEER_PROFILES[0]
      );
    }
    return DEMO_ACTOR_BY_ROLE[role];
  }, [role, volunteerId]);

  const metrics = useMemo(() => {
    const availableStock = snapshot.bundles.reduce((sum, b) => sum + b.availableQty, 0);
    const activeClaims = snapshot.claims.filter(
      (c) => c.status === 'CLAIMED' || c.status === 'PICKED_UP' || c.status === 'IN_TRANSIT',
    );
    const inFlightUnits = activeClaims.reduce((sum, c) => sum + c.qty, 0);
    const deliveredUnits = snapshot.shelterRequests.reduce((sum, r) => sum + r.deliveredQty, 0);
    const unmetNeed = snapshot.shelterRequests.reduce(
      (sum, r) =>
        r.needStatus === 'CANCELLED' ? sum : sum + Math.max(0, r.needQty - r.allocatedQty),
      0,
    );
    return {
      availableStock,
      activeClaimCount: activeClaims.length,
      inFlightUnits,
      deliveredUnits,
      unmetNeed,
    };
  }, [snapshot.bundles, snapshot.claims, snapshot.shelterRequests]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <SkipLink targetId="main-content" />

      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                BlanketRun
              </h1>
              <Badge tone="info">Winter Relief Coordination</Badge>
              {storageEngine && (
                <Badge tone={storageEngine === 'dynamodb' ? 'success' : 'neutral'} mono>
                  {storageEngine === 'dynamodb' ? 'Amazon DynamoDB' : 'In-Memory Parity'}
                </Badge>
              )}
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

            {role === 'VOLUNTEER' && (
              <select
                aria-label="Active volunteer profile"
                value={volunteerId}
                onChange={(e) => setVolunteerId(e.target.value)}
                className="min-h-10 rounded-lg border border-slate-400 bg-white px-2.5 text-xs font-semibold text-slate-900"
              >
                {VOLUNTEER_PROFILES.map((vol) => (
                  <option key={vol.id} value={vol.id}>
                    {vol.name}
                  </option>
                ))}
              </select>
            )}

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

        {!loading && !errorMessage && snapshot.collectionPoints.length === 0 && (
          <AlertBanner
            tone="info"
            title="Database Ready — No Winter Relief Stock Loaded Yet"
            action={
              <Button
                variant="primary"
                onClick={() => void handleResetSeedData()}
                disabled={resetting}
                aria-busy={resetting}
              >
                {resetting ? 'Loading Seed...' : 'Load Winter Relief Seed Data'}
              </Button>
            }
          >
            Your backend is connected cleanly. Click{' '}
            <strong>Load Winter Relief Seed Data</strong> to populate starter
            CollectionPoints, StockBundles, and ShelterRequests.
          </AlertBanner>
        )}

        <section aria-label="Live operational summary">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-3">
              <dt className="text-xs font-semibold text-slate-600">
                Available Stock
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.availableStock}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-3">
              <dt className="text-xs font-semibold text-slate-600">
                Active Claims
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-blue-800 tabular-nums">
                {metrics.activeClaimCount}{' '}
                <span className="text-xs font-semibold text-slate-600">
                  ({metrics.inFlightUnits} items)
                </span>
              </dd>
            </div>
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-3">
              <dt className="text-xs font-semibold text-slate-600">
                Delivered
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-green-800 tabular-nums">
                {metrics.deliveredUnits}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-3">
              <dt className="text-xs font-semibold text-slate-600">
                Open Shelter Need
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-amber-900 tabular-nums">
                {metrics.unmetNeed}
              </dd>
            </div>
          </dl>
        </section>

        {/* Member 3 Mount Slot 1: RerouteBanner */}
        <div data-slot="reroute-banner">
          {slots?.rerouteBanner ?? (
            <RerouteBanner
              key={`reroute-${resetNonce}`}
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
          claims={snapshot.claims}
          selectedCpId={selectedCpId}
          onSelectCollectionPoint={setSelectedCpId}
        />

        {/* Member 3 Mount Slots 2, 3, 4: ClaimsPanel, RaceDemoPanel, LedgerPanel */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div data-slot="claims-panel">
            {slots?.claimsPanel ?? (
              <ClaimsPanel
                key={`claims-${resetNonce}`}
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
                key={`race-${resetNonce}`}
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