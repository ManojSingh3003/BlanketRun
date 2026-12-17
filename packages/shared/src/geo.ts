import type { Claim, GeoPoint, RerouteSuggestion, ShelterRequest } from './types.js';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Compute great-circle distance in km (zero paid map APIs). */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  return Number((2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))).toFixed(2));
}

/** Rank nearby matching shelters that can absorb mid-route surplus items. */
export function computeRerouteSuggestions(
  claims: Claim[],
  requests: ShelterRequest[],
): RerouteSuggestion[] {
  const requestById = new Map(requests.map((r) => [r.requestId, r]));
  const urgencyRank: Record<ShelterRequest['urgency'], number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

  return claims
    .filter((c) => c.rerouteRequired && c.surplusQty > 0 && (c.status === 'IN_TRANSIT' || c.status === 'PICKED_UP'))
    .map((claim) => {
      const origin = requestById.get(claim.requestId);
      const candidates = requests
        .filter((req) => {
          const remaining = Math.max(0, req.needQty - req.allocatedQty);
          return (
            req.requestId !== claim.requestId &&
            req.category === claim.category &&
            req.needStatus !== 'CANCELLED' &&
            req.needStatus !== 'FULFILLED' &&
            remaining > 0
          );
        })
        .map((req) => ({
          requestId: req.requestId,
          shelterId: req.shelterId,
          shelterName: req.shelterName,
          remainingNeed: Math.max(0, req.needQty - req.allocatedQty),
          distanceKm: origin ? haversineDistanceKm(origin, req) : 0,
          urgency: req.urgency,
        }))
        .sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency] || a.distanceKm - b.distanceKm)
        .slice(0, 3);

      return {
        claimId: claim.claimId,
        surplusQty: claim.surplusQty,
        fromRequestId: claim.requestId,
        candidates,
      };
    });
}
