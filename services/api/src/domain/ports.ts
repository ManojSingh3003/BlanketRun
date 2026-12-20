import type {
  Claim,
  ClaimStatus,
  CollectionPoint,
  CreateBundleInput,
  CreateClaimInput,
  CreateShelterRequestInput,
  LedgerEvent,
  ShelterRequest,
  StockBundle,
} from '@blanketrun/shared';

export interface ClaimMutationResult {
  claim: Claim;
  replayed: boolean;
}

export interface ShelterUpdateResult {
  request: ShelterRequest;
  impactedClaims: Claim[];
}

export interface ReallocateResult {
  releasedClaim: Claim;
  newClaim: Claim;
}

/**
 * Dependency Inversion port: domain logic depends strictly on this contract.
 * Implemented by InMemoryTransactionalRepository (local/tests) and DynamoDbStockRepository (AWS).
 */
export interface StockRepository {
  getSnapshot(): Promise<{
    collectionPoints: CollectionPoint[];
    bundles: StockBundle[];
    shelterRequests: ShelterRequest[];
    claims: Claim[];
    ledger: LedgerEvent[];
  }>;

  createClaimAtomic(input: CreateClaimInput): Promise<ClaimMutationResult>;

  advanceClaimStatus(
    claimId: string,
    nextStatus: Extract<ClaimStatus, 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RELEASED'>,
    actorId: string,
  ): Promise<Claim>;

  updateShelterNeedAtomic(
    requestId: string,
    newNeedQty: number,
    cancel: boolean,
    actorId: string,
  ): Promise<ShelterUpdateResult>;

  reallocateClaimAtomic(
    claimId: string,
    targetRequestId: string,
    actorId: string,
  ): Promise<ReallocateResult>;

  createBundleAtomic(input: CreateBundleInput): Promise<StockBundle>;

  createShelterRequestAtomic(input: CreateShelterRequestInput): Promise<ShelterRequest>;

  resetDemoState(): Promise<void>;
}

