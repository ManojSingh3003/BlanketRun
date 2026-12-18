import { useState } from 'react';
import type { ShelterRequest, UserRole } from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ApiError, updateShelterNeed } from '../../lib/apiClient';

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
      : Math.max(
          0,
          request.needQty - request.allocatedQty - request.deliveredQty,
        );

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
  const canManage = role === 'SHELTER' || role === 'COORDINATOR';

  return (
    <Card
      title="Nearby Shelter Requests"
      subtitle="Live shelter demand with mid-route cut and cancel controls"
      headerAction={
        <Badge tone="neutral">{shelterRequests.length} ShelterRequests</Badge>
      }
    >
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
      ) : shelterRequests.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          No ShelterRequests found. Use Reset Seed Data to load sample requests.
        </p>
      ) : (
        <div className="space-y-3">
          {shelterRequests.map((req) => {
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