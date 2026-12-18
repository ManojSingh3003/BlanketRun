import { useState } from 'react';
import type {
  CollectionPoint,
  ShelterRequest,
  StockBundle,
  UserRole,
} from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import {
  ApiConflictError,
  ApiError,
  createClaim,
} from '../../lib/apiClient';

export interface InventoryBoardProps {
  collectionPoints: CollectionPoint[];
  bundles: StockBundle[];
  shelterRequests: ShelterRequest[];
  role: UserRole;
  volunteerId: string;
  volunteerName: string;
  selectedCpId: string | null;
  loading: boolean;
  onSelectCollectionPoint: (cpId: string) => void;
  onRefresh: () => Promise<void> | void;
  onConflict?: (message: string) => void;
}

interface NoticeState {
  tone: 'success' | 'conflict' | 'error';
  title: string;
  message: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `claim-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

interface StockBundleRowProps {
  bundle: StockBundle;
  eligibleShelters: ShelterRequest[];
  canClaim: boolean;
  role: UserRole;
  volunteerId: string;
  volunteerName: string;
  onRefresh: () => Promise<void> | void;
  onNotice: (notice: NoticeState) => void;
  onConflict?: (message: string) => void;
}

function StockBundleRow({
  bundle,
  eligibleShelters,
  canClaim,
  role,
  volunteerId,
  volunteerName,
  onRefresh,
  onNotice,
  onConflict,
}: StockBundleRowProps) {
  const [selectedRequestId, setSelectedRequestId] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const activeRequestId = eligibleShelters.some(
    (req) => req.requestId === selectedRequestId,
  )
    ? selectedRequestId
    : (eligibleShelters[0]?.requestId ?? '');

  const parsedQty = Number.parseInt(qtyInput, 10);
  const isValidQty =
    Number.isInteger(parsedQty) &&
    parsedQty >= 1 &&
    parsedQty <= bundle.availableQty;

  const isDisabled =
    submitting ||
    !canClaim ||
    bundle.availableQty <= 0 ||
    !activeRequestId ||
    !isValidQty;

  async function handleClaim() {
    if (isDisabled) return;

    setSubmitting(true);
    try {
      const result = await createClaim(
        {
          cpId: bundle.cpId,
          bundleId: bundle.bundleId,
          requestId: activeRequestId,
          qty: parsedQty,
          expectedBundleVersion: bundle.version,
          volunteerId,
          volunteerName,
          idempotencyKey: generateIdempotencyKey(),
        },
        role,
      );

      onNotice({
        tone: 'success',
        title: result.replayed ? 'Claim already recorded' : 'Pickup claimed',
        message: `Claimed ${parsedQty} from ${bundle.label} (v${bundle.version}).`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        const liveDetail =
          err.liveAvailableQty !== undefined && err.liveVersion !== undefined
            ? ` Live stock is now ${err.liveAvailableQty} available (v${err.liveVersion}).`
            : '';
        const msg = `${err.message}${liveDetail}`;
        onNotice({
          tone: 'conflict',
          title: '409 Conflict — CONFLICT_STALE_VERSION',
          message: msg,
        });
        onConflict?.(msg);
        await onRefresh();
      } else if (err instanceof ApiError) {
        onNotice({
          tone: 'error',
          title: `Claim failed (${err.code})`,
          message: err.message,
        });
      } else {
        onNotice({
          tone: 'error',
          title: 'Network error',
          message: 'Could not reach the BlanketRun API. Check your connection.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const shelterSelectId = `shelter-select-${bundle.bundleId}`;
  const qtyInputId = `qty-input-${bundle.bundleId}`;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">
            {bundle.label}
          </span>
          <Badge tone="info">{bundle.category}</Badge>
          <Badge tone="neutral">Size: {bundle.size}</Badge>
          <Badge tone="neutral" mono>
            v{bundle.version}
          </Badge>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Badge tone={bundle.availableQty > 0 ? 'success' : 'danger'}>
            Available: {bundle.availableQty}
          </Badge>
          <Badge tone="warn">Reserved: {bundle.reservedQty}</Badge>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <label
            htmlFor={shelterSelectId}
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Target ShelterRequest
          </label>
          <select
            id={shelterSelectId}
            value={activeRequestId}
            onChange={(e) => setSelectedRequestId(e.target.value)}
            disabled={eligibleShelters.length === 0 || submitting}
            className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
          >
            {eligibleShelters.length === 0 ? (
              <option value="">No open {bundle.category} requests</option>
            ) : (
              eligibleShelters.map((req) => (
                <option key={req.requestId} value={req.requestId}>
                  {req.shelterName} ({req.urgency} · {req.needStatus} · need{' '}
                  {req.needQty})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="w-24">
          <label
            htmlFor={qtyInputId}
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Qty
          </label>
          <input
            id={qtyInputId}
            type="number"
            min={1}
            max={Math.max(1, bundle.availableQty)}
            step={1}
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            disabled={bundle.availableQty <= 0 || submitting}
            className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100"
          />
        </div>

        <Button
          variant="primary"
          onClick={handleClaim}
          disabled={isDisabled}
          aria-busy={submitting}
        >
          {submitting ? 'Claiming...' : 'Claim Pickup'}
        </Button>
      </div>
    </div>
  );
}

export function InventoryBoard({
  collectionPoints,
  bundles,
  shelterRequests,
  role,
  volunteerId,
  volunteerName,
  selectedCpId,
  loading,
  onSelectCollectionPoint,
  onRefresh,
  onConflict,
}: InventoryBoardProps) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const canClaim = role === 'VOLUNTEER' || role === 'COORDINATOR';

  return (
    <Card
      title="Collection Points & StockBundles"
      subtitle="Optimistic-locked winter relief stock ready for volunteer pickup"
      headerAction={
        <Badge tone="neutral">{bundles.length} StockBundles</Badge>
      }
    >
      {!canClaim && (
        <AlertBanner tone="info" className="mb-3">
          Viewing as <strong>SHELTER</strong>. Switch role to{' '}
          <strong>VOLUNTEER</strong> or <strong>COORDINATOR</strong> to claim
          pickups.
        </AlertBanner>
      )}

      {notice && (
        <AlertBanner
          tone={notice.tone}
          title={notice.title}
          onDismiss={() => setNotice(null)}
          className="mb-3"
        >
          {notice.message}
        </AlertBanner>
      )}

      {loading && collectionPoints.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          Loading CollectionPoints and StockBundles...
        </p>
      ) : collectionPoints.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          No CollectionPoints found. Use Reset Seed Data to load sample stock.
        </p>
      ) : (
        <div className="space-y-4">
          {collectionPoints.map((cp) => {
            const cpBundles = bundles.filter((b) => b.cpId === cp.cpId);
            const isSelected = selectedCpId === cp.cpId;

            return (
              <article
                key={cp.cpId}
                className={[
                  'rounded-lg border p-3 transition-colors',
                  isSelected
                    ? 'border-blue-700 bg-blue-50/40'
                    : 'border-slate-300 bg-white',
                ].join(' ')}
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {cp.name}
                    </h3>
                    <p className="text-xs text-slate-600">{cp.address}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge tone="neutral" mono>
                      {cp.cpId}
                    </Badge>
                    <Button
                      variant={isSelected ? 'primary' : 'secondary'}
                      onClick={() => onSelectCollectionPoint(cp.cpId)}
                      aria-pressed={isSelected}
                    >
                      {isSelected ? 'Selected on Map' : 'Focus on Map'}
                    </Button>
                  </div>
                </div>

                {cpBundles.length === 0 ? (
                  <p className="text-xs text-slate-600">
                    No StockBundles at this CollectionPoint.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {cpBundles.map((bundle) => {
                      const eligibleShelters = shelterRequests.filter(
                        (req) =>
                          req.category === bundle.category &&
                          (req.needStatus === 'OPEN' ||
                            req.needStatus === 'PARTIAL'),
                      );

                      return (
                        <StockBundleRow
                          key={bundle.bundleId}
                          bundle={bundle}
                          eligibleShelters={eligibleShelters}
                          canClaim={canClaim}
                          role={role}
                          volunteerId={volunteerId}
                          volunteerName={volunteerName}
                          onRefresh={onRefresh}
                          onNotice={setNotice}
                          {...(onConflict ? { onConflict } : {})}
                        />
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </Card>
  );
}