import { useMemo, useState } from 'react';
import type {
  RaceSimulationResult,
  ShelterRequest,
  StockBundle,
  UserRole,
} from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ApiError, runRaceSimulation } from '../../lib/apiClient';

const DEFAULT_COMPETITOR_COUNT = 5;
const DEFAULT_QTY_PER_VOLUNTEER = 1;

export interface RaceDemoPanelProps {
  bundles: StockBundle[];
  shelterRequests: ShelterRequest[];
  role?: UserRole;
  onRefresh: () => Promise<void> | void;
}

export function RaceDemoPanel({
  bundles,
  shelterRequests,
  role = 'COORDINATOR',
  onRefresh,
}: RaceDemoPanelProps) {
  const [selectedBundleId, setSelectedBundleId] = useState<string>('');
  const [selectedRequestId, setSelectedRequestId] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<string>(String(DEFAULT_QTY_PER_VOLUNTEER));
  const [running, setRunning] = useState<boolean>(false);
  const [result, setResult] = useState<RaceSimulationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeBundle = useMemo(() => {
    const chosen = bundles.find((b) => b.bundleId === selectedBundleId);
    if (chosen) return chosen;
    return bundles.find((b) => b.availableQty > 0) ?? bundles[0] ?? null;
  }, [bundles, selectedBundleId]);

  const matchingRequests = useMemo(() => {
    if (!activeBundle) return [];
    const openMatching = shelterRequests.filter(
      (req) =>
        req.category === activeBundle.category &&
        (req.needStatus === 'OPEN' || req.needStatus === 'PARTIAL'),
    );
    if (openMatching.length > 0) return openMatching;
    return shelterRequests.filter((req) => req.category === activeBundle.category);
  }, [activeBundle, shelterRequests]);

  const activeRequest = useMemo(() => {
    const chosen = matchingRequests.find((r) => r.requestId === selectedRequestId);
    return chosen ?? matchingRequests[0] ?? null;
  }, [matchingRequests, selectedRequestId]);

  const parsedQty = Number.parseInt(qtyInput, 10);
  const isValidQty =
    Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 50;

  const isDisabled = running || !activeBundle || !activeRequest || !isValidQty;

  async function handleSimulateRace() {
    if (isDisabled || !activeBundle || !activeRequest) return;

    setRunning(true);
    setErrorMessage(null);
    try {
      const simResult = await runRaceSimulation(
        {
          bundleId: activeBundle.bundleId,
          requestId: activeRequest.requestId,
          qtyPerVolunteer: parsedQty,
          competitorCount: DEFAULT_COMPETITOR_COUNT,
        },
        role,
      );
      setResult(simResult);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(`${err.code}: ${err.message}`);
      } else {
        setErrorMessage(
          'Could not reach the BlanketRun API to run the concurrency race proof.',
        );
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <Card
      title="Simultaneous Claim Race Proof"
      subtitle="Fires 5 concurrent Claims on the exact same StockBundle version"
      headerAction={<Badge tone="warn">409 Conflict Proof</Badge>}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label
              htmlFor="race-bundle-select"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Target StockBundle
            </label>
            <select
              id="race-bundle-select"
              value={activeBundle?.bundleId ?? ''}
              onChange={(e) => {
                setSelectedBundleId(e.target.value);
                setSelectedRequestId('');
              }}
              disabled={bundles.length === 0 || running}
              className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
            >
              {bundles.length === 0 ? (
                <option value="">No StockBundles loaded</option>
              ) : (
                bundles.map((bundle) => (
                  <option key={bundle.bundleId} value={bundle.bundleId}>
                    {bundle.label} ({bundle.availableQty} left · v{bundle.version})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-1">
            <label
              htmlFor="race-shelter-select"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Target ShelterRequest
            </label>
            <select
              id="race-shelter-select"
              value={activeRequest?.requestId ?? ''}
              onChange={(e) => setSelectedRequestId(e.target.value)}
              disabled={matchingRequests.length === 0 || running}
              className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
            >
              {matchingRequests.length === 0 ? (
                <option value="">No matching ShelterRequests</option>
              ) : (
                matchingRequests.map((req) => (
                  <option key={req.requestId} value={req.requestId}>
                    {req.shelterName} ({req.needStatus})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-1">
            <label
              htmlFor="race-qty-input"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Qty / Volunteer
            </label>
            <input
              id="race-qty-input"
              type="number"
              min={1}
              max={50}
              step={1}
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              disabled={running}
              className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>

        <Button
          variant="primary"
          onClick={() => void handleSimulateRace()}
          disabled={isDisabled}
          aria-busy={running}
          className="w-full"
        >
          {running
            ? 'Running 5 Concurrent Claims...'
            : 'Simulate 5 Volunteers Claiming Simultaneously'}
        </Button>

        {!isValidQty && (
          <p className="text-xs font-semibold text-red-700" role="alert">
            Enter a whole number between 1 and 50 for quantity per volunteer.
          </p>
        )}

        {errorMessage && (
          <AlertBanner
            tone="error"
            title="Race simulation failed"
            onDismiss={() => setErrorMessage(null)}
          >
            {errorMessage}
          </AlertBanner>
        )}

        {result && (
          <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-3">
            <div aria-live="polite">
              <AlertBanner
                tone={result.succeeded === 1 ? 'success' : 'conflict'}
                title={`${result.succeeded} Committed (201) vs ${result.conflicts} Rejected (409 Conflict)`}
              >
                Bundle <span className="font-mono font-semibold">{result.bundleId}</span>{' '}
                processed <span className="tabular-nums">{result.attempted}</span>{' '}
                simultaneous attempts atomically. Final live stock:{' '}
                <strong className="tabular-nums">
                  {result.finalAvailableQty} available
                </strong>
                ,{' '}
                <strong className="tabular-nums">
                  {result.finalReservedQty} reserved
                </strong>{' '}
                at{' '}
                <strong className="font-mono">v{result.finalVersion}</strong>.
              </AlertBanner>
            </div>

            <dl className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded-md border border-slate-200 bg-white p-2">
                <dt className="text-xs font-semibold text-slate-600">
                  Attempted
                </dt>
                <dd className="mt-0.5 text-lg font-extrabold text-slate-900">
                  {result.attempted}
                </dd>
              </div>
              <div className="rounded-md border border-green-300 bg-green-50 p-2">
                <dt className="text-xs font-semibold text-green-900">
                  Committed (201)
                </dt>
                <dd className="mt-0.5 text-lg font-extrabold text-green-800">
                  {result.succeeded}
                </dd>
              </div>
              <div className="rounded-md border border-amber-400 bg-amber-50 p-2">
                <dt className="text-xs font-semibold text-amber-950">
                  409 Conflict
                </dt>
                <dd className="mt-0.5 text-lg font-extrabold text-amber-900">
                  {result.conflicts}
                </dd>
              </div>
            </dl>

            <ul
              className="space-y-1.5"
              aria-label="Per-volunteer race outcomes"
            >
              {result.outcomes.map((outcome) => {
                const won = outcome.status === 'COMMITTED';
                return (
                  <li
                    key={outcome.volunteerId}
                    className={[
                      'flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs',
                      won
                        ? 'border-green-300 bg-green-50 text-green-950'
                        : 'border-amber-300 bg-white text-slate-900',
                    ].join(' ')}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold">
                        {outcome.volunteerId}
                      </span>
                      <Badge tone={won ? 'success' : 'warn'} mono>
                        {outcome.httpStatus} {outcome.status}
                      </Badge>
                    </div>
                    <span className="text-slate-700">{outcome.message}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}
