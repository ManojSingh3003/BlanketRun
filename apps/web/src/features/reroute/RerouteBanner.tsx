import { useMemo, useState } from 'react';
import type {
  Claim,
  RerouteCandidate,
  RerouteSuggestion,
  ShelterRequest,
  UserRole,
} from '@blanketrun/shared';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import {
  ApiConflictError,
  ApiError,
  reallocateClaim,
} from '../../lib/apiClient';

export interface RerouteBannerProps {
  rerouteSuggestions: RerouteSuggestion[];
  claims?: Claim[];
  shelterRequests?: ShelterRequest[];
  role: UserRole;
  actorId: string;
  onRefresh: () => Promise<void> | void;
  onConflict?: (message: string) => void;
}

interface NoticeState {
  tone: 'success' | 'conflict' | 'error';
  title: string;
  message: string;
}

const URGENCY_TONE: Record<ShelterRequest['urgency'], BadgeTone> = {
  HIGH: 'danger',
  MEDIUM: 'warn',
  LOW: 'info',
};

export function RerouteBanner({
  rerouteSuggestions,
  claims = [],
  shelterRequests = [],
  role,
  actorId,
  onRefresh,
  onConflict,
}: RerouteBannerProps) {
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const canReroute = role === 'VOLUNTEER' || role === 'COORDINATOR';

  const claimById = useMemo(
    () => new Map(claims.map((c) => [c.claimId, c])),
    [claims],
  );
  const requestById = useMemo(
    () => new Map(shelterRequests.map((r) => [r.requestId, r])),
    [shelterRequests],
  );

  if (rerouteSuggestions.length === 0 && !notice) {
    return null;
  }

  async function handleReroute(
    suggestion: RerouteSuggestion,
    candidate: RerouteCandidate,
  ) {
    if (!canReroute || submittingKey !== null) return;

    const key = `${suggestion.claimId}:${candidate.requestId}`;
    setSubmittingKey(key);
    try {
      await reallocateClaim(
        suggestion.claimId,
        { targetRequestId: candidate.requestId, actorId },
        role,
      );
      setNotice({
        tone: 'success',
        title: 'Surplus reallocated atomically',
        message: `Rerouted ${suggestion.surplusQty} surplus item(s) from Claim ${suggestion.claimId} to ${candidate.shelterName} (${candidate.distanceKm} km away).`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        const msg = err.message;
        setNotice({
          tone: 'conflict',
          title: '409 Conflict — Reroute rejected',
          message: msg,
        });
        onConflict?.(msg);
        await onRefresh();
      } else if (err instanceof ApiError) {
        setNotice({
          tone: 'error',
          title: `Reroute failed (${err.code})`,
          message: err.message,
        });
      } else {
        setNotice({
          tone: 'error',
          title: 'Network error',
          message: 'Could not reach the BlanketRun API to reallocate surplus.',
        });
      }
    } finally {
      setSubmittingKey(null);
    }
  }

  return (
    <div className="space-y-3">
      {notice && (
        <div aria-live="polite">
          <AlertBanner
            tone={notice.tone}
            title={notice.title}
            onDismiss={() => setNotice(null)}
          >
            {notice.message}
          </AlertBanner>
        </div>
      )}

      {rerouteSuggestions.length > 0 && (
        <section
          role="alert"
          aria-labelledby="reroute-banner-heading"
          className="rounded-xl border-2 border-amber-600 bg-amber-50 p-4 text-amber-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-amber-300 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="reroute-banner-heading"
                  className="text-base font-extrabold tracking-tight text-amber-950"
                >
                  SURPLUS_REROUTE_REQUIRED
                </h2>
                <Badge tone="danger">
                  {rerouteSuggestions.length} Active Alert
                  {rerouteSuggestions.length === 1 ? '' : 's'}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-amber-900">
                A ShelterRequest reduced or cancelled need while a volunteer
                carried items. Tap a ranked nearby shelter below to reallocate
                surplus stock atomically.
              </p>
            </div>
          </div>

          {!canReroute && (
            <p className="mt-3 rounded-md border border-amber-400 bg-white px-3 py-2 text-xs font-semibold text-slate-900">
              Viewing as <strong>SHELTER</strong>. Switch role to{' '}
              <strong>VOLUNTEER</strong> or <strong>COORDINATOR</strong> to
              execute 1-Tap Reroute.
            </p>
          )}

          <div className="mt-3 space-y-3">
            {rerouteSuggestions.map((suggestion) => {
              const claim = claimById.get(suggestion.claimId);
              const originReq = requestById.get(suggestion.fromRequestId);
              const originLabel = originReq?.shelterName ?? suggestion.fromRequestId;
              const categoryLabel = claim?.category ?? 'items';
              const claimBusy =
                submittingKey?.startsWith(`${suggestion.claimId}:`) ?? false;

              return (
                <article
                  key={suggestion.claimId}
                  className="rounded-lg border border-amber-400 bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {claim?.volunteerName ?? 'Active Volunteer'}
                      </span>
                      <Badge tone="danger" className="tabular-nums">
                        SURPLUS {suggestion.surplusQty} {categoryLabel}
                      </Badge>
                      <Badge tone="neutral" mono>
                        {suggestion.claimId}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-700">
                      Origin:{' '}
                      <span className="font-semibold text-slate-900">
                        {originLabel}
                      </span>
                      {claim ? (
                        <span className="tabular-nums">
                          {' '}
                          (carrying {claim.qty} {claim.category})
                        </span>
                      ) : null}
                    </p>
                  </div>

                  {suggestion.candidates.length === 0 ? (
                    <p className="mt-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      No open matching ShelterRequests found right now. Release
                      the surplus back to the CollectionPoint or ask another
                      shelter to open a matching request.
                    </p>
                  ) : (
                    <ul
                      className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3"
                      aria-label={`Suggested shelters for Claim ${suggestion.claimId}`}
                    >
                      {suggestion.candidates.map((candidate, idx) => {
                        const isThisBusy =
                          submittingKey ===
                          `${suggestion.claimId}:${candidate.requestId}`;

                        return (
                          <li
                            key={candidate.requestId}
                            className="flex flex-col justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 p-3"
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-slate-700">
                                  #{idx + 1} Match
                                </span>
                                <Badge tone={URGENCY_TONE[candidate.urgency]}>
                                  {candidate.urgency}
                                </Badge>
                              </div>
                              <p className="mt-1 text-sm font-bold text-slate-900">
                                {candidate.shelterName}
                              </p>
                              <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700 tabular-nums">
                                <div>
                                  <dt className="inline font-semibold">Dist:</dt>{' '}
                                  <dd className="inline">
                                    {candidate.distanceKm} km
                                  </dd>
                                </div>
                                <div>
                                  <dt className="inline font-semibold">Need:</dt>{' '}
                                  <dd className="inline">
                                    {candidate.remainingNeed} left
                                  </dd>
                                </div>
                              </dl>
                            </div>

                            <Button
                              variant="primary"
                              disabled={!canReroute || claimBusy}
                              aria-busy={isThisBusy}
                              onClick={() =>
                                void handleReroute(suggestion, candidate)
                              }
                              className="w-full"
                            >
                              {isThisBusy ? 'Rerouting...' : '1-Tap Reroute'}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
