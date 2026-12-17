import type { NeedStatus } from '@blanketrun/shared';

/** Shared NeedStatus transition helper used by both InMemory and DynamoDB stores. */
export function deriveNeedStatus(
  needQty: number,
  allocatedQty: number,
  deliveredQty: number,
  cancelled: boolean,
): NeedStatus {
  if (cancelled) return 'CANCELLED';
  if (deliveredQty >= needQty && needQty > 0) return 'FULFILLED';
  if (allocatedQty > 0) return 'PARTIAL';
  return 'OPEN';
}
