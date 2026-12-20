import { useEffect, useMemo, useState } from 'react';
import type {
  Claim,
  ClaimStatus,
  CollectionPoint,
  ShelterRequest,
  StockBundle,
  UserRole,
} from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import {
  ApiConflictError,
  ApiError,
  advanceClaimStatus,
} from '../../lib/apiClient';

type NextClaimStatus = 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RELEASED';

interface TransitionAction {
  nextStatus: NextClaimStatus;
  label: string;
  variant: 'primary' | 'secondary' | 'danger';
}

const ALLOWED_TRANSITION_ACTIONS: Record<ClaimStatus, readonly TransitionAction[]> = {
  CLAIMED: [
    { nextStatus: 'PICKED_UP', label: 'Mark Picked Up', variant: 'primary' },
    { nextStatus: 'RELEASED', label: 'Release Back', variant: 'danger' },
  ],
  PICKED_UP: [
    { nextStatus: 'IN_TRANSIT', label: 'Start Route (In Transit)', variant: 'primary' },
    { nextStatus: 'DELIVERED', label: 'Confirm Delivered', variant: 'secondary' },
    { nextStatus: 'RELEASED', label: 'Release Back', variant: 'danger' },
  ],
  IN_TRANSIT: [
    { nextStatus: 'DELIVERED', label: 'Confirm Delivered', variant: 'primary' },
    { nextStatus: 'RELEASED', label: 'Release Back', variant: 'danger' },
  ],
  DELIVERED: [],
  REALLOCATED: [],
  RELEASED: [],
};

const STATUS_BADGE_TONE: Record<ClaimStatus, BadgeTone> = {
  CLAIMED: 'info',
  PICKED_UP: 'info',
  IN_TRANSIT: 'warn',
  DELIVERED: 'success',
  REALLOCATED: 'neutral',
  RELEASED: 'neutral',
};

const ACTIVE_STATUSES = new Set<ClaimStatus>(['CLAIMED', 'PICKED_UP', 'IN_TRANSIT']);
const LEASE_WARN_SECONDS = 300;
const TICK_INTERVAL_MS = 1000;

interface NoticeState {
  tone: 'success' | 'conflict' | 'error';
  title: string;
  message: string;
}

export interface ClaimsPanelProps {
  claims: Claim[];
  collectionPoints?: CollectionPoint[];
  bundles?: StockBundle[];
  shelterRequests?: ShelterRequest[];
  role: UserRole;
  actorId: string;
  loading?: boolean;
  onRefresh: () => Promise<void> | void;
  onConflict?: (message: string) => void;
}

function formatLeaseStatus(expiresAtSeconds: number, nowSeconds: number): {
  label: string;
  tone: BadgeTone;
} {
  const expiryTime = new Date(expiresAtSeconds * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const remaining = expiresAtSeconds - nowSeconds;

  if (remaining <= 0) {
    return { label: `Lease expired (${expiryTime})`, tone: 'danger' };
  }

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const countdown =
    minutes >= 60
      ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
      : `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;

  return {
    label: `Lease: ${countdown} left (expires ${expiryTime})`,
    tone: remaining <= LEASE_WARN_SECONDS ? 'warn' : 'neutral',
  };
}

function isActiveClaim(claim: Claim): boolean {
  return ACTIVE_STATUSES.has(claim.status);
}

export function ClaimsPanel({
  claims,
  collectionPoints = [],
  bundles = [],
  shelterRequests = [],
  role,
  actorId,
  loading = false,
  onRefresh,
  onConflict,
}: ClaimsPanelProps) {
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [nowSeconds, setNowSeconds] = useState<number>(() => Math.floor(Date.now() / 1000));

  const canAct = role === 'VOLUNTEER' || role === 'COORDINATOR';

  const hasActiveClaims = useMemo(() => claims.some(isActiveClaim), [claims]);

  // Visibility-aware 1s lease countdown tick only while active claims exist
  useEffect(() => {
    if (!hasActiveClaims) return;

    let timerId: number | null = null;

    const startTick = () => {
      if (timerId !== null) return;
      timerId = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          setNowSeconds(Math.floor(Date.now() / 1000));
        }
      }, TICK_INTERVAL_MS);
    };

    const stopTick = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowSeconds(Math.floor(Date.now() / 1000));
        startTick();
      } else {
        stopTick();
      }
    };

    if (document.visibilityState === 'visible') {
      startTick();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopTick();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [hasActiveClaims]);

  const cpNameById = useMemo(
    () => new Map(collectionPoints.map((cp) => [cp.cpId, cp.name])),
    [collectionPoints],
  );
  const bundleLabelById = useMemo(
    () => new Map(bundles.map((b) => [b.bundleId, b.label])),
    [bundles],
  );
  const shelterNameByRequestId = useMemo(
    () => new Map(shelterRequests.map((r) => [r.requestId, r.shelterName])),
    [shelterRequests],
  );

  const sortedClaims = useMemo(() => {
    return [...claims].sort((a, b) => {
      const aActive = isActiveClaim(a) ? 0 : 1;
      const bActive = isActiveClaim(b) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const aReroute = a.rerouteRequired && a.surplusQty > 0 ? 0 : 1;
      const bReroute = b.rerouteRequired && b.surplusQty > 0 ? 0 : 1;
      if (aReroute !== bReroute) return aReroute - bReroute;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [claims]);

  const activeCount = useMemo(() => claims.filter(isActiveClaim).length, [claims]);
  const surplusCount = useMemo(
    () => claims.filter((c) => c.rerouteRequired && c.surplusQty > 0 && isActiveClaim(c)).length,
    [claims],
  );

  async function handleTransition(claim: Claim, action: TransitionAction) {
    if (!canAct || submittingKey !== null) return;

    const key = `${claim.claimId}:${action.nextStatus}`;
    setSubmittingKey(key);
    try {
      await advanceClaimStatus(
        claim.claimId,
        { nextStatus: action.nextStatus, actorId },
        role,
      );
      setNotice({
        tone: 'success',
        title: `Claim moved to ${action.nextStatus}`,
        message: `${claim.claimId} (${claim.qty} ${claim.category}) updated by ${actorId}.`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        const msg = err.message;
        setNotice({
          tone: 'conflict',
          title: '409 Conflict — CONFLICT_STALE_VERSION',
          message: msg,
        });
        onConflict?.(msg);
        await onRefresh();
      } else if (err instanceof ApiError) {
        setNotice({
          tone: 'error',
          title: `Status update failed (${err.code})`,
          message: err.message,
        });
      } else {
        setNotice({
          tone: 'error',
          title: 'Network error',
          message: 'Could not reach the BlanketRun API to update this Claim.',
        });
      }
    } finally {
      setSubmittingKey(null);
    }
  }

  return (
    <Card
      title="Volunteer Claims & Route Status"
      subtitle="CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED (or RELEASED)"
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="info">{activeCount} Active</Badge>
          {surplusCount > 0 && (
            <Badge tone="danger">{surplusCount} Surplus Alert</Badge>
          )}
          <Badge tone="neutral">{claims.length} Total</Badge>
        </div>
      }
    >
      {!canAct && (
        <AlertBanner tone="info" className="mb-3">
          Viewing as <strong>SHELTER</strong>. Switch role to{' '}
          <strong>VOLUNTEER</strong> or <strong>COORDINATOR</strong> to advance
          or release Claims.
        </AlertBanner>
      )}

      {notice && (
        <div aria-live="polite" className="mb-3">
          <AlertBanner
            tone={notice.tone}
            title={notice.title}
            onDismiss={() => setNotice(null)}
          >
            {notice.message}
          </AlertBanner>
        </div>
      )}

      {loading && claims.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600" aria-busy="true">
          Loading Claims...
        </p>
      ) : sortedClaims.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm font-semibold text-slate-900">
            No Claims yet
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Claim a StockBundle from Collection Points above to start a
            volunteer route and track lease expiry.
          </p>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Volunteer claims list">
          {sortedClaims.map((claim) => {
            const active = isActiveClaim(claim);
            const hasSurplus = claim.rerouteRequired && claim.surplusQty > 0;
            const actions = ALLOWED_TRANSITION_ACTIONS[claim.status];
            const cpName = cpNameById.get(claim.cpId) ?? claim.cpId;
            const bundleLabel = bundleLabelById.get(claim.bundleId) ?? claim.bundleId;
            const shelterName =
              shelterNameByRequestId.get(claim.requestId) ?? claim.requestId;
            const lease = active ? formatLeaseStatus(claim.expiresAt, nowSeconds) : null;
            const claimBusy = submittingKey?.startsWith(`${claim.claimId}:`) ?? false;

            return (
              <li
                key={claim.claimId}
                className={[
                  'rounded-lg border p-3 transition-colors',
                  hasSurplus
                    ? 'border-amber-600 bg-amber-50/70'
                    : active
                      ? 'border-slate-300 bg-white'
                      : 'border-slate-200 bg-slate-50',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {claim.volunteerName}
                      </span>
                      <Badge tone={STATUS_BADGE_TONE[claim.status]}>
                        {claim.status}
                      </Badge>
                      {hasSurplus && (
                        <Badge tone="danger">
                          SURPLUS {claim.surplusQty}
                        </Badge>
                      )}
                      <Badge tone="neutral" mono>
                        {claim.claimId}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-700">
                      <strong className="tabular-nums">
                        {claim.qty} {claim.category}
                      </strong>{' '}
                      from <span>{cpName}</span> ({bundleLabel}) &rarr;{' '}
                      <span className="font-semibold">{shelterName}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral" mono>
                      v{claim.version}
                    </Badge>
                    {lease ? (
                      <Badge tone={lease.tone} className="tabular-nums">
                        {lease.label}
                      </Badge>
                    ) : (
                      <Badge tone="neutral" className="tabular-nums">
                        Updated{' '}
                        {new Date(claim.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </Badge>
                    )}
                  </div>
                </div>

                {hasSurplus && (
                  <p className="mt-2 rounded-md border border-amber-400 bg-amber-100/70 px-2.5 py-1.5 text-xs font-semibold text-amber-950">
                    {claim.status === 'CLAIMED' ? (
                      <>
                        SURPLUS_REROUTE_REQUIRED: Shelter demand dropped below
                        this Claim by{' '}
                        <span className="tabular-nums">{claim.surplusQty}</span>{' '}
                        {claim.category}. Mark Picked Up to unlock reroute
                        suggestions, or Release Back to the CollectionPoint.
                      </>
                    ) : (
                      <>
                        SURPLUS_REROUTE_REQUIRED: Shelter demand dropped below
                        this Claim. Use the Reroute Banner above to reallocate{' '}
                        <span className="tabular-nums">{claim.surplusQty}</span>{' '}
                        surplus {claim.category} atomically.
                      </>
                    )}
                  </p>
                )}

                {actions.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {actions.map((action) => {
                      const isThisBusy =
                        submittingKey === `${claim.claimId}:${action.nextStatus}`;
                      return (
                        <Button
                          key={action.nextStatus}
                          variant={action.variant}
                          disabled={!canAct || claimBusy}
                          aria-busy={isThisBusy}
                          onClick={() => void handleTransition(claim, action)}
                        >
                          {isThisBusy ? 'Updating...' : action.label}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
