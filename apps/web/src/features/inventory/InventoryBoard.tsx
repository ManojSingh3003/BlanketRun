import { useState } from 'react';
import type {
  CollectionPoint,
  ItemCategory,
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
  createBundle,
  createClaim,
} from '../../lib/apiClient';

type CategoryFilter = 'ALL' | ItemCategory;
const CATEGORY_OPTIONS: readonly CategoryFilter[] = ['ALL', 'blankets', 'jackets', 'thermals'];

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

      <div
        aria-hidden="true"
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className="h-full rounded-full bg-emerald-600 transition-all duration-300"
          style={{
            width: `${
              bundle.availableQty + bundle.reservedQty > 0
                ? Math.round(
                    (bundle.availableQty / (bundle.availableQty + bundle.reservedQty)) * 100,
                  )
                : 0
            }%`,
          }}
        />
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
              eligibleShelters.map((req) => {
                const rem = Math.max(0, req.needQty - req.allocatedQty);
                return (
                  <option key={req.requestId} value={req.requestId}>
                    {req.shelterName} ({req.urgency} · {req.needStatus} · {rem} needed)
                  </option>
                );
              })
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
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newCpId, setNewCpId] = useState<string>('');
  const [newCategory, setNewCategory] = useState<ItemCategory>('blankets');
  const [newSize, setNewSize] = useState<string>('Adult M/L');
  const [newLabel, setNewLabel] = useState<string>('');
  const [newQty, setNewQty] = useState<string>('12');
  const [addingBundle, setAddingBundle] = useState<boolean>(false);

  const canClaim = role === 'VOLUNTEER' || role === 'COORDINATOR';
  const canLogDonation = role === 'COORDINATOR';
  const activeNewCpId = collectionPoints.some((cp) => cp.cpId === newCpId)
    ? newCpId
    : (selectedCpId ?? collectionPoints[0]?.cpId ?? '');

  async function handleLogDonation(e: React.FormEvent) {
    e.preventDefault();
    const parsedQty = Number.parseInt(newQty, 10);
    if (!activeNewCpId || !newLabel.trim() || !newSize.trim() || !Number.isInteger(parsedQty) || parsedQty < 1) {
      return;
    }
    setAddingBundle(true);
    try {
      const created = await createBundle(
        {
          cpId: activeNewCpId,
          category: newCategory,
          size: newSize.trim(),
          label: newLabel.trim(),
          qty: parsedQty,
          actorId: volunteerId,
        },
        role,
      );
      setNotice({
        tone: 'success',
        title: 'Donation logged atomically',
        message: `Added ${created.availableQty} ${created.category} (${created.label}) at ${created.cpId}.`,
      });
      setNewLabel('');
      setShowAddForm(false);
      await onRefresh();
    } catch (err) {
      setNotice({
        tone: 'error',
        title: err instanceof ApiError ? `Intake failed (${err.code})` : 'Intake failed',
        message: err instanceof Error ? err.message : 'Unable to log donated StockBundle.',
      });
    } finally {
      setAddingBundle(false);
    }
  }

  return (
    <Card
      title="Collection Points & StockBundles"
      subtitle="Optimistic-locked winter relief stock ready for volunteer pickup"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{bundles.length} StockBundles</Badge>
          {canLogDonation && (
            <Button
              variant="secondary"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-2.5 py-1 text-xs"
            >
              {showAddForm ? 'Close Form' : '+ Log Donation'}
            </Button>
          )}
        </div>
      }
    >
      {canLogDonation && showAddForm && (
        <form
          onSubmit={(e) => void handleLogDonation(e)}
          className="mb-4 space-y-2.5 rounded-lg border border-blue-300 bg-blue-50/50 p-3"
        >
          <p className="text-xs font-bold text-slate-900">
            Log Incoming Winter Donation (DynamoDB STOCK_ADDED)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="new-bundle-cp" className="mb-1 block text-xs font-semibold text-slate-700">
                CollectionPoint
              </label>
              <select
                id="new-bundle-cp"
                value={activeNewCpId}
                onChange={(e) => setNewCpId(e.target.value)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
              >
                {collectionPoints.map((cp) => (
                  <option key={cp.cpId} value={cp.cpId}>
                    {cp.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-bundle-cat" className="mb-1 block text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                id="new-bundle-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ItemCategory)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
              >
                <option value="blankets">blankets</option>
                <option value="jackets">jackets</option>
                <option value="thermals">thermals</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-bundle-label" className="mb-1 block text-xs font-semibold text-slate-700">
                Bundle Label
              </label>
              <input
                id="new-bundle-label"
                type="text"
                required
                placeholder="e.g. Merino Thermal Pack"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-xs text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="new-bundle-size" className="mb-1 block text-xs font-semibold text-slate-700">
                  Size
                </label>
                <input
                  id="new-bundle-size"
                  type="text"
                  required
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                  className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="new-bundle-qty" className="mb-1 block text-xs font-semibold text-slate-700">
                  Qty
                </label>
                <input
                  id="new-bundle-qty"
                  type="number"
                  min={1}
                  max={2000}
                  required
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={addingBundle} aria-busy={addingBundle}>
            {addingBundle ? 'Saving Bundle...' : 'Add Donated Stock'}
          </Button>
        </form>
      )}

      <div
        role="group"
        aria-label="Filter stock bundles by category"
        className="mb-3 flex flex-wrap items-center gap-1.5"
      >
        {CATEGORY_OPTIONS.map((cat) => (
          <Button
            key={cat}
            variant={categoryFilter === cat ? 'primary' : 'secondary'}
            aria-pressed={categoryFilter === cat}
            onClick={() => setCategoryFilter(cat)}
            className="px-2.5 py-1 text-xs"
          >
            {cat === 'ALL' ? 'All Categories' : cat}
          </Button>
        ))}
      </div>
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
            const cpBundles = bundles.filter(
              (b) =>
                b.cpId === cp.cpId &&
                (categoryFilter === 'ALL' || b.category === categoryFilter),
            );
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