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
    const totalActiveNeed = snapshot.shelterRequests.reduce(
      (sum, r) => (r.needStatus === 'CANCELLED' ? sum : sum + r.needQty),
      0,
    );
    const coveredUnits = snapshot.shelterRequests.reduce(
      (sum, r) =>
        r.needStatus === 'CANCELLED'
          ? sum
          : sum + Math.min(r.needQty, Math.max(r.allocatedQty, r.deliveredQty)),
      0,
    );
    const unmetNeed = snapshot.shelterRequests.reduce(
      (sum, r) =>
        r.needStatus === 'CANCELLED' ? sum : sum + Math.max(0, r.needQty - r.allocatedQty),
      0,
    );
    const coveragePct =
      totalActiveNeed > 0 ? Math.min(100, Math.round((coveredUnits / totalActiveNeed) * 100)) : 0;
    return {
      availableStock,
      activeClaimCount: activeClaims.length,
      inFlightUnits,
      deliveredUnits,
      totalActiveNeed,
      coveredUnits,
      coveragePct,
      unmetNeed,
    };
  }, [snapshot.bundles, snapshot.claims, snapshot.shelterRequests]);

  const snowSpecks = [
    { left: '6%', size: '5px', delay: '0s', duration: '9s' },
    { left: '19%', size: '4px', delay: '2.1s', duration: '11s' },
    { left: '34%', size: '6px', delay: '4.2s', duration: '10s' },
    { left: '54%', size: '4px', delay: '1.3s', duration: '8.5s' },
    { left: '72%', size: '5px', delay: '3.4s', duration: '12s' },
    { left: '89%', size: '4px', delay: '0.7s', duration: '9.5s' },
  ] as const;

  return (
    <div className="min-h-screen text-slate-900">
      <SkipLink targetId="main-content" />

      <header className="winter-hero border-b border-sky-900 text-white shadow-md">
        {snowSpecks.map((s) => (
          <span
            key={s.left}
            aria-hidden="true"
            className="winter-snow-dot"
            style={{
              left: s.left,
              width: s.size,
              height: s.size,
              animationDelay: s.delay,
              animationDuration: s.duration,
            }}
          />
        ))}

        <div className="border-b border-white/10 bg-slate-950/45 px-4 py-1.5 text-xs text-sky-100">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full bg-amber-400 motion-safe:animate-pulse"
              />
              <span className="font-mono font-semibold tracking-wide text-amber-300">
                WINTER RELIEF DISPATCH LIVE
              </span>
              <span className="hidden text-sky-200 sm:inline">
                · {metrics.inFlightUnits} items en route · {metrics.deliveredUnits} delivered ·{' '}
                {metrics.unmetNeed} shelter need remaining
              </span>
            </div>
            <span className="font-mono text-sky-200">
              {lastSyncedAt ? `Synced ${lastSyncedAt}` : 'Connecting...'}
            </span>
          </div>
        </div>

        <div className="relative mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-gradient-to-br from-orange-600 to-amber-600 shadow-inner"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m-7-7 7-7 7 7M5 20h14" />
              </svg>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-white">
                  BlanketRun
                </h1>
                <span className="rounded-full border border-sky-300/35 bg-sky-900/60 px-2.5 py-0.5 text-xs font-semibold text-sky-100">
                  Cold-Night Warmth Network
                </span>
                {storageEngine && (
                  <span
                    className={[
                      'rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold',
                      storageEngine === 'dynamodb'
                        ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-200'
                        : 'border-sky-300/30 bg-slate-900/70 text-sky-200',
                    ].join(' ')}
                  >
                    {storageEngine === 'dynamodb' ? 'Amazon DynamoDB' : 'In-Memory Parity'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-sky-200">
                Turning donated blankets, jackets &amp; thermals into atomic, conflict-free shelter deliveries.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Active user role"
              className="inline-flex rounded-lg border border-sky-700/70 bg-slate-950/70 p-1"
            >
              {ROLES.map((itemRole) => {
                const isActive = role === itemRole;
                return (
                  <Button
                    key={itemRole}
                    variant={isActive ? 'primary' : 'secondary'}
                    onClick={() => setRole(itemRole)}
                    aria-pressed={isActive}
                    className={[
                      'border-0 px-3 py-1.5 text-xs',
                      !isActive ? 'bg-transparent text-sky-100 hover:bg-white/10' : '',
                    ].join(' ')}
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
                className="min-h-10 rounded-lg border border-sky-400/40 bg-slate-900 px-2.5 text-xs font-semibold text-white"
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

        <section aria-label="Live operational summary" className="space-y-3">
          <div className="rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-white to-sky-50 px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900">
                Night Warmth Coverage ({metrics.coveredUnits} of {metrics.totalActiveNeed} winter items claimed or delivered)
              </span>
              <span className="font-mono font-bold text-orange-800 tabular-nums">
                {metrics.coveragePct}% Covered
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Winter shelter need coverage"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={metrics.coveragePct}
              className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-orange-600 via-amber-500 to-emerald-600 transition-all duration-500"
                style={{ width: `${metrics.coveragePct}%` }}
              />
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-sky-200 bg-white px-4 py-3 shadow-xs">
              <dt className="text-xs font-semibold text-slate-600">
                Available Stock
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.availableStock}
              </dd>
            </div>
            <div className="rounded-xl border border-sky-200 bg-white px-4 py-3 shadow-xs">
              <dt className="text-xs font-semibold text-slate-600">
                Active Claims
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-sky-900 tabular-nums">
                {metrics.activeClaimCount}{' '}
                <span className="text-xs font-semibold text-slate-600">
                  ({metrics.inFlightUnits} items)
                </span>
              </dd>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-xs">
              <dt className="text-xs font-semibold text-slate-600">
                Delivered
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
                {metrics.deliveredUnits}
              </dd>
            </div>
            <div className="rounded-xl border border-amber-200 bg-white px-4 py-3 shadow-xs">
              <dt className="text-xs font-semibold text-slate-600">
                Open Shelter Need
              </dt>
              <dd className="mt-1 text-2xl font-extrabold text-orange-800 tabular-nums">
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

      <footer className="mt-8 border-t border-sky-200 bg-white/80 py-4 text-center text-xs text-slate-600">
        BlanketRun · Winter Relief Dispatch · AWS Amplify + Lambda + DynamoDB ($0 Free Tier)
      </footer>
    </div>
  );
}

export default App;