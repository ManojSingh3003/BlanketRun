export type ItemCategory = 'blankets' | 'jackets' | 'thermals';

export type NeedStatus = 'OPEN' | 'PARTIAL' | 'FULFILLED' | 'CANCELLED';

export type ClaimStatus =
  | 'CLAIMED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'REALLOCATED'
  | 'RELEASED';

export type UserRole = 'COORDINATOR' | 'SHELTER' | 'VOLUNTEER';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface CollectionPoint extends GeoPoint {
  cpId: string;
  name: string;
  address: string;
}

export interface StockBundle {
  bundleId: string;
  cpId: string;
  category: ItemCategory;
  size: string;
  label: string;
  availableQty: number;
  reservedQty: number;
  version: number;
}

export interface ShelterRequest extends GeoPoint {
  requestId: string;
  shelterId: string;
  shelterName: string;
  address: string;
  category: ItemCategory;
  needQty: number;
  allocatedQty: number;
  deliveredQty: number;
  urgency: 'HIGH' | 'MEDIUM' | 'LOW';
  needStatus: NeedStatus;
  needVersion: number;
}

export interface Claim {
  claimId: string;
  volunteerId: string;
  volunteerName: string;
  cpId: string;
  bundleId: string;
  requestId: string;
  shelterId: string;
  category: ItemCategory;
  qty: number;
  status: ClaimStatus;
  surplusQty: number;
  rerouteRequired: boolean;
  expiresAt: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RerouteCandidate {
  requestId: string;
  shelterId: string;
  shelterName: string;
  remainingNeed: number;
  distanceKm: number;
  urgency: ShelterRequest['urgency'];
}

export interface RerouteSuggestion {
  claimId: string;
  surplusQty: number;
  fromRequestId: string;
  candidates: RerouteCandidate[];
}

export interface LedgerEvent {
  eventId: string;
  txId: string;
  action:
    | 'CLAIM_CREATED'
    | 'CLAIM_CONFLICT'
    | 'CLAIM_IDEMPOTENT_REPLAY'
    | 'CLAIM_STATUS_CHANGED'
    | 'SHELTER_NEED_UPDATED'
    | 'CLAIM_REALLOCATED'
    | 'STOCK_ADDED'
    | 'SHELTER_REQUEST_CREATED';
  actorId: string;
  entityId: string;
  delta: number;
  outcome: 'COMMITTED' | 'CONFLICT_REJECTED' | 'REPLAYED';
  detail: string;
  timestamp: string;
}

export interface SnapshotResponse {
  collectionPoints: CollectionPoint[];
  bundles: StockBundle[];
  shelterRequests: ShelterRequest[];
  claims: Claim[];
  rerouteSuggestions: RerouteSuggestion[];
  ledger: LedgerEvent[];
}

export interface ConflictErrorPayload {
  code: 'CONFLICT_STALE_VERSION';
  message: string;
  details?: {
    liveAvailableQty?: number;
    liveVersion?: number;
  };
}

export interface RaceSimulationResult {
  bundleId: string;
  attempted: number;
  succeeded: number;
  conflicts: number;
  finalAvailableQty: number;
  finalReservedQty: number;
  finalVersion: number;
  outcomes: Array<{
    volunteerId: string;
    status: 'COMMITTED' | 'CONFLICT_REJECTED';
    httpStatus: 201 | 409;
    message: string;
  }>;
}
