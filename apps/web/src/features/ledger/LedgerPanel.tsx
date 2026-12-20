import { useMemo, useState } from 'react';
import type { LedgerEvent } from '@blanketrun/shared';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

type OutcomeFilter = 'ALL' | LedgerEvent['outcome'];

const OUTCOME_BADGE_TONE: Record<LedgerEvent['outcome'], BadgeTone> = {
  COMMITTED: 'success',
  CONFLICT_REJECTED: 'danger',
  REPLAYED: 'info',
};

const FILTER_OPTIONS: readonly { value: OutcomeFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'COMMITTED', label: 'COMMITTED' },
  { value: 'CONFLICT_REJECTED', label: 'CONFLICT_REJECTED' },
  { value: 'REPLAYED', label: 'REPLAYED' },
];

export interface LedgerPanelProps {
  ledger: LedgerEvent[];
  loading?: boolean;
}

export function LedgerPanel({ ledger, loading = false }: LedgerPanelProps) {
  const [filter, setFilter] = useState<OutcomeFilter>('ALL');

  const counts = useMemo(() => {
    const result: Record<OutcomeFilter, number> = {
      ALL: ledger.length,
      COMMITTED: 0,
      CONFLICT_REJECTED: 0,
      REPLAYED: 0,
    };
    for (const evt of ledger) {
      result[evt.outcome] += 1;
    }
    return result;
  }, [ledger]);

  const visibleEvents = useMemo(() => {
    if (filter === 'ALL') return ledger;
    return ledger.filter((evt) => evt.outcome === filter);
  }, [ledger, filter]);

  return (
    <Card
      title="Transaction Ledger"
      subtitle="Immutable audit trail of committed stock mutations, 409 conflicts, and idempotent replays"
      headerAction={
        <div
          role="group"
          aria-label="Filter ledger events by outcome"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isActive = filter === opt.value;
            return (
              <Button
                key={opt.value}
                variant={isActive ? 'primary' : 'secondary'}
                aria-pressed={isActive}
                onClick={() => setFilter(opt.value)}
                className="px-2.5 py-1 text-xs"
              >
                {opt.label} ({counts[opt.value]})
              </Button>
            );
          })}
        </div>
      }
    >
      <p className="sr-only" aria-live="polite">
        Showing {visibleEvents.length} of {ledger.length} LedgerEvent rows.
      </p>

      {loading && ledger.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600" aria-busy="true">
          Loading LedgerEvents...
        </p>
      ) : visibleEvents.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {ledger.length === 0
              ? 'No LedgerEvents recorded yet'
              : `No ${filter} events in the current ledger`}
          </p>
          {filter !== 'ALL' && (
            <Button
              variant="secondary"
              onClick={() => setFilter('ALL')}
              className="mt-3"
            >
              Show All Events
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <caption className="sr-only">
              Immutable BlanketRun transaction ledger ordered newest first
            </caption>
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">
                  Outcome
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Action
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Actor / Entity
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  Delta
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Detail
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Timestamp
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {visibleEvents.map((evt) => {
                const deltaText =
                  evt.delta > 0 ? `+${evt.delta}` : String(evt.delta);
                return (
                  <tr key={evt.eventId} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2 align-top">
                      <Badge tone={OUTCOME_BADGE_TONE[evt.outcome]} mono>
                        {evt.outcome}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 align-top font-mono font-semibold text-slate-900">
                      {evt.action}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-slate-700">
                      <div className="font-mono font-semibold text-slate-900">
                        {evt.actorId}
                      </div>
                      <div className="font-mono text-[11px] text-slate-600">
                        {evt.entityId}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right align-top font-mono font-bold tabular-nums text-slate-900">
                      {deltaText}
                    </td>
                    <td className="min-w-56 px-3 py-2 align-top text-slate-800">
                      {evt.detail}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 align-top font-mono tabular-nums text-slate-600">
                      {new Date(evt.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
