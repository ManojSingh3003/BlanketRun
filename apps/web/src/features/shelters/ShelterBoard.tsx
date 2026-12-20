import { useState } from 'react';
import type { ItemCategory, ShelterRequest, UserRole } from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ApiError, createShelterRequest, updateShelterNeed } from '../../lib/apiClient';

type CategoryFilter = 'ALL' | ItemCategory;
const CATEGORY_OPTIONS: readonly CategoryFilter[] = ['ALL', 'blankets', 'jackets', 'thermals'];

const ZONE_PRESETS = [
  { id: 'anand-vihar', label: 'Anand Vihar Transit Hub', address: 'ISBT Transit Block C', lat: 28.6469, lng: 77.316 },
  { id: 'sarai-kale', label: 'Sarai Kale Khan Refuge', address: 'Ring Road South Block', lat: 28.5895, lng: 77.2591 },
  { id: 'majnu-tila', label: 'Majnu Ka Tila Camp', address: 'Outer Ring North Ward', lat: 28.7024, lng: 77.2273 },
  { id: 'karol-bagh', label: 'Karol Bagh Night Shelter', address: 'Pusa Road Annex', lat: 28.6519, lng: 77.1909 },
] as const;

export interface ShelterBoardProps {
  shelterRequests: ShelterRequest[];
  role: UserRole;
  actorId: string;
  loading: boolean;
  distanceKmByRequestId?: Record<string, number>;
  onRefresh: () => Promise<void> | void;
}

interface NoticeState {
  tone: 'success' | 'error';
  title: string;
  message: string;
}

const URGENCY_TONE: Record<ShelterRequest['urgency'], BadgeTone> = {
  HIGH: 'danger',
  MEDIUM: 'warn',
  LOW: 'success',
};

const STATUS_TONE: Record<ShelterRequest['needStatus'], BadgeTone> = {
  OPEN: 'info',
  PARTIAL: 'warn',
  FULFILLED: 'success',
  CANCELLED: 'danger',
};

function getDefaultCutQty(req: ShelterRequest): number {
  if (req.needQty <= 1) return 0;
  return Math.max(req.deliveredQty, Math.floor(req.needQty / 2));
}

interface ShelterRequestRowProps {
  request: ShelterRequest;
  canManage: boolean;
  role: UserRole;
  actorId: string;
  distanceKm?: number;
  onRefresh: () => Promise<void> | void;
  onNotice: (notice: NoticeState) => void;
}

function ShelterRequestRow({
  request,
  canManage,
  role,
  actorId,
  distanceKm,
  onRefresh,
  onNotice,
}: ShelterRequestRowProps) {
  const [cutQtyInput, setCutQtyInput] = useState<string>(() =>
    String(getDefaultCutQty(request)),
  );
  const [submitting, setSubmitting] = useState<'cut' | 'cancel' | null>(null);

  const remainingQty =
    request.needStatus === 'CANCELLED'
      ? 0
      : Math.max(0, request.needQty - request.allocatedQty);

  const parsedNewQty = Number.parseInt(cutQtyInput, 10);
  const isValidNewQty =
    Number.isInteger(parsedNewQty) &&
    parsedNewQty >= 0 &&
    parsedNewQty <= 2000 &&
    parsedNewQty !== request.needQty;

  const isClosed =
    request.needStatus === 'CANCELLED' || request.needStatus === 'FULFILLED';

  async function handleUpdateNeed(newNeedQty: number, cancel: boolean) {
    setSubmitting(cancel ? 'cancel' : 'cut');
    try {
      await updateShelterNeed(
        request.requestId,
        {
          newNeedQty,
          ...(cancel ? { cancel: true } : {}),
          actorId,
        },
        role,
      );

      onNotice({
        tone: 'success',
        title: cancel ? 'ShelterRequest cancelled' : 'ShelterRequest updated',
        message: cancel
          ? `${request.shelterName} need cancelled. Any IN_TRANSIT surplus will trigger SURPLUS_REROUTE_REQUIRED.`
          : `${request.shelterName} needQty updated to ${newNeedQty}. Any IN_TRANSIT surplus will trigger SURPLUS_REROUTE_REQUIRED.`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotice({
          tone: 'error',
          title: `Update failed (${err.code})`,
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
      setSubmitting(null);
    }
  }

  const cutInputId = `cut-need-${request.requestId}`;

  return (
    <article className="rounded-lg border border-slate-300 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {request.shelterName}
          </h3>
          <p className="text-xs text-slate-600">
            {request.address}
            {distanceKm !== undefined ? ` · ${distanceKm.toFixed(1)} km away` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={URGENCY_TONE[request.urgency]}>{request.urgency}</Badge>
          <Badge tone={STATUS_TONE[request.needStatus]}>
            {request.needStatus}
          </Badge>
          <Badge tone="info">{request.category}</Badge>
          <Badge tone="neutral" mono>
            v{request.needVersion}
          </Badge>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2.5 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-slate-600">Need</dt>
          <dd className="font-bold text-slate-900">{request.needQty}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Allocated</dt>
          <dd className="font-bold text-amber-900">{request.allocatedQty}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Delivered</dt>
          <dd className="font-bold text-green-800">{request.deliveredQty}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Remaining</dt>
          <dd className="font-bold text-blue-800">{remainingQty}</dd>
        </div>
      </dl>

      {request.needStatus !== 'CANCELLED' && request.needQty > 0 && (
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>Fulfillment Progress</span>
            <span>
              {Math.min(100, Math.round((request.allocatedQty / request.needQty) * 100))}% allocated
            </span>
          </div>
          <div
            aria-hidden="true"
            className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round((request.deliveredQty / request.needQty) * 100))}%`,
              }}
            />
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    0,
                    Math.round(
                      ((request.allocatedQty - request.deliveredQty) / request.needQty) * 100,
                    ),
                  ),
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="w-28">
          <label
            htmlFor={cutInputId}
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            New needQty
          </label>
          <input
            id={cutInputId}
            type="number"
            min={0}
            max={2000}
            step={1}
            value={cutQtyInput}
            onChange={(e) => setCutQtyInput(e.target.value)}
            disabled={!canManage || isClosed || submitting !== null}
            className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100"
          />
        </div>

        <Button
          variant="secondary"
          onClick={() => handleUpdateNeed(parsedNewQty, false)}
          disabled={!canManage || isClosed || !isValidNewQty || submitting !== null}
          aria-busy={submitting === 'cut'}
        >
          {submitting === 'cut' ? 'Updating...' : 'Cut Need Mid-Route'}
        </Button>

        <Button
          variant="danger"
          onClick={() => handleUpdateNeed(0, true)}
          disabled={!canManage || isClosed || submitting !== null}
          aria-busy={submitting === 'cancel'}
        >
          {submitting === 'cancel' ? 'Cancelling...' : 'Cancel Need'}
        </Button>
      </div>
    </article>
  );
}

export function ShelterBoard({
  shelterRequests,
  role,
  actorId,
  loading,
  distanceKmByRequestId,
  onRefresh,
}: ShelterBoardProps) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [zoneId, setZoneId] = useState<string>(ZONE_PRESETS[0].id);
  const [shelterName, setShelterName] = useState<string>('');
  const [category, setCategory] = useState<ItemCategory>('blankets');
  const [urgency, setUrgency] = useState<ShelterRequest['urgency']>('HIGH');
  const [needQty, setNeedQty] = useState<string>('14');
  const [postingNeed, setPostingNeed] = useState<boolean>(false);

  const canManage = role === 'SHELTER' || role === 'COORDINATOR';
  const visibleRequests = shelterRequests.filter(
    (req) => categoryFilter === 'ALL' || req.category === categoryFilter,
  );

  async function handlePostNeed(e: React.FormEvent) {
    e.preventDefault();
    const zone = ZONE_PRESETS.find((z) => z.id === zoneId) ?? ZONE_PRESETS[0];
    const parsedQty = Number.parseInt(needQty, 10);
    if (!shelterName.trim() || !Number.isInteger(parsedQty) || parsedQty < 1) return;

    setPostingNeed(true);
    try {
      const created = await createShelterRequest(
        {
          shelterName: shelterName.trim(),
          address: zone.address,
          lat: zone.lat,
          lng: zone.lng,
          category,
          needQty: parsedQty,
          urgency,
          actorId,
        },
        role,
      );
      setNotice({
        tone: 'success',
        title: 'ShelterRequest posted',
        message: `${created.shelterName} requested ${created.needQty} ${created.category} (${created.urgency}).`,
      });
      setShelterName('');
      setShowAddForm(false);
      await onRefresh();
    } catch (err) {
      setNotice({
        tone: 'error',
        title: err instanceof ApiError ? `Post failed (${err.code})` : 'Post failed',
        message: err instanceof Error ? err.message : 'Unable to post ShelterRequest.',
      });
    } finally {
      setPostingNeed(false);
    }
  }

  return (
    <Card
      title="Nearby Shelter Requests"
      subtitle="Live shelter demand with mid-route cut and cancel controls"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{shelterRequests.length} ShelterRequests</Badge>
          {canManage && (
            <Button
              variant="secondary"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-2.5 py-1 text-xs"
            >
              {showAddForm ? 'Close Form' : '+ Post Need'}
            </Button>
          )}
        </div>
      }
    >
      {canManage && showAddForm && (
        <form
          onSubmit={(e) => void handlePostNeed(e)}
          className="mb-4 space-y-2.5 rounded-lg border border-blue-300 bg-blue-50/50 p-3"
        >
          <p className="text-xs font-bold text-slate-900">
            Post New Nearby ShelterRequest (DynamoDB SHELTER_REQUEST_CREATED)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="new-shelter-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Shelter Name
              </label>
              <input
                id="new-shelter-name"
                type="text"
                required
                placeholder="e.g. Anand Vihar Winter Camp"
                value={shelterName}
                onChange={(e) => setShelterName(e.target.value)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="new-shelter-zone" className="mb-1 block text-xs font-semibold text-slate-700">
                Location Zone
              </label>
              <select
                id="new-shelter-zone"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
              >
                {ZONE_PRESETS.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-shelter-cat" className="mb-1 block text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                id="new-shelter-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
              >
                <option value="blankets">blankets</option>
                <option value="jackets">jackets</option>
                <option value="thermals">thermals</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="new-shelter-urgency" className="mb-1 block text-xs font-semibold text-slate-700">
                  Urgency
                </label>
                <select
                  id="new-shelter-urgency"
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as ShelterRequest['urgency'])}
                  className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
                >
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
              <div>
                <label htmlFor="new-shelter-qty" className="mb-1 block text-xs font-semibold text-slate-700">
                  Need Qty
                </label>
                <input
                  id="new-shelter-qty"
                  type="number"
                  min={1}
                  max={2000}
                  required
                  value={needQty}
                  onChange={(e) => setNeedQty(e.target.value)}
                  className="min-h-10 w-full rounded-md border border-slate-400 bg-white px-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={postingNeed} aria-busy={postingNeed}>
            {postingNeed ? 'Posting Request...' : 'Post Shelter Need'}
          </Button>
        </form>
      )}

      <div
        role="group"
        aria-label="Filter shelter requests by category"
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
      {!canManage && (
        <AlertBanner tone="info" className="mb-3">
          Viewing as <strong>VOLUNTEER</strong>. Switch role to{' '}
          <strong>SHELTER</strong> or <strong>COORDINATOR</strong> to trigger
          mid-route need cuts or cancellations.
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

      {loading && shelterRequests.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          Loading ShelterRequests...
        </p>
      ) : visibleRequests.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          No ShelterRequests match this filter.
        </p>
      ) : (
        <div className="space-y-3">
          {visibleRequests.map((req) => {
            const dist = distanceKmByRequestId?.[req.requestId];
            return (
              <ShelterRequestRow
                key={req.requestId}
                request={req}
                canManage={canManage}
                role={role}
                actorId={actorId}
                onRefresh={onRefresh}
                onNotice={setNotice}
                {...(dist !== undefined ? { distanceKm: dist } : {})}
              />
            );
          })}
        </div>
      )}
    </Card>
  );
}