import { randomUUID } from 'node:crypto';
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
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors.js';
import { deriveNeedStatus } from '../domain/needStatus.js';
import type {
  ClaimMutationResult,
  ReallocateResult,
  ShelterUpdateResult,
  StockRepository,
} from '../domain/ports.js';
import { createInitialSeed } from './seedData.js';

const CLAIM_LEASE_SECONDS = 3600;

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Local zero-cost repository mirroring DynamoDB TransactWriteItems semantics:
 * optimistic version checks, idempotency keys, and all-or-nothing updates.
 */
export class InMemoryTransactionalRepository implements StockRepository {
  private collectionPoints: CollectionPoint[] = [];
  private bundles = new Map<string, StockBundle>();
  private requests = new Map<string, ShelterRequest>();
  private claims = new Map<string, Claim>();
  private idempotencyIndex = new Map<string, string>();
  private ledger: LedgerEvent[] = [];

  constructor() {
    this.seed();
  }

  private seed(): void {
    const initial = createInitialSeed();
    this.collectionPoints = initial.collectionPoints;
    this.bundles = new Map(initial.bundles.map((b) => [b.bundleId, b]));
    this.requests = new Map(initial.shelterRequests.map((r) => [r.requestId, r]));
    this.claims = new Map(initial.claims.map((c) => [c.claimId, c]));
    this.idempotencyIndex.clear();
    this.ledger = [...initial.ledger];
  }

  private pushLedger(event: Omit<LedgerEvent, 'eventId' | 'timestamp'>): void {
    this.ledger.unshift({
      ...event,
      eventId: `evt-${randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
    });
    if (this.ledger.length > 100) this.ledger.length = 100;
  }

  async resetDemoState(): Promise<void> {
    this.seed();
  }

  async getSnapshot() {
    return {
      collectionPoints: clone(this.collectionPoints),
      bundles: clone([...this.bundles.values()]),
      shelterRequests: clone([...this.requests.values()]),
      claims: clone([...this.claims.values()]),
      ledger: clone(this.ledger),
    };
  }

  async createClaimAtomic(input: CreateClaimInput): Promise<ClaimMutationResult> {
    const existingClaimId = this.idempotencyIndex.get(input.idempotencyKey);
    if (existingClaimId) {
      const existing = this.claims.get(existingClaimId);
      if (existing) {
        this.pushLedger({
          txId: `tx-${randomUUID().slice(0, 8)}`,
          action: 'CLAIM_IDEMPOTENT_REPLAY',
          actorId: input.volunteerId,
          entityId: existing.claimId,
          delta: 0,
          outcome: 'REPLAYED',
          detail: `Idempotent replay for key ${input.idempotencyKey}`,
        });
        return { claim: clone(existing), replayed: true };
      }
    }

    const bundle = this.bundles.get(input.bundleId);
    if (!bundle || bundle.cpId !== input.cpId) {
      throw new NotFoundError(`StockBundle ${input.bundleId} not found at ${input.cpId}`);
    }

    const req = this.requests.get(input.requestId);
    if (!req) {
      throw new NotFoundError(`ShelterRequest ${input.requestId} not found`);
    }
    if (req.category !== bundle.category) {
      throw new ValidationError(
        `Category mismatch: bundle is ${bundle.category}, request needs ${req.category}`,
      );
    }
    if (req.needStatus === 'CANCELLED' || req.needStatus === 'FULFILLED') {
      throw new ConflictError(`ShelterRequest ${req.requestId} is already ${req.needStatus}`);
    }

    const txId = `tx-${randomUUID().slice(0, 8)}`;

    if (bundle.version !== input.expectedBundleVersion) {
      this.pushLedger({
        txId,
        action: 'CLAIM_CONFLICT',
        actorId: input.volunteerId,
        entityId: bundle.bundleId,
        delta: 0,
        outcome: 'CONFLICT_REJECTED',
        detail: `Stale version: client expected v${input.expectedBundleVersion}, current is v${bundle.version}`,
      });
      throw new ConflictError(
        `Bundle updated by another volunteer (expected v${input.expectedBundleVersion}, live v${bundle.version}). Refresh and retry.`,
        { liveAvailableQty: bundle.availableQty, liveVersion: bundle.version },
      );
    }

    if (bundle.availableQty < input.qty) {
      this.pushLedger({
        txId,
        action: 'CLAIM_CONFLICT',
        actorId: input.volunteerId,
        entityId: bundle.bundleId,
        delta: 0,
        outcome: 'CONFLICT_REJECTED',
        detail: `Insufficient stock: requested ${input.qty}, available ${bundle.availableQty}`,
      });
      throw new ConflictError(
        `Insufficient stock: requested ${input.qty}, only ${bundle.availableQty} left.`,
        { liveAvailableQty: bundle.availableQty, liveVersion: bundle.version },
      );
    }

    const nowIso = new Date().toISOString();
    const claim: Claim = {
      claimId: `clm-${randomUUID().slice(0, 8)}`,
      volunteerId: input.volunteerId,
      volunteerName: input.volunteerName,
      cpId: input.cpId,
      bundleId: input.bundleId,
      requestId: input.requestId,
      shelterId: req.shelterId,
      category: bundle.category,
      qty: input.qty,
      status: 'CLAIMED',
      surplusQty: 0,
      rerouteRequired: false,
      expiresAt: Math.floor(Date.now() / 1000) + CLAIM_LEASE_SECONDS,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    bundle.availableQty -= input.qty;
    bundle.reservedQty += input.qty;
    bundle.version += 1;

    req.allocatedQty += input.qty;
    req.needStatus = deriveNeedStatus(req.needQty, req.allocatedQty, req.deliveredQty, false);
    req.needVersion += 1;

    this.claims.set(claim.claimId, claim);
    this.idempotencyIndex.set(input.idempotencyKey, claim.claimId);

    this.pushLedger({
      txId,
      action: 'CLAIM_CREATED',
      actorId: input.volunteerId,
      entityId: claim.claimId,
      delta: -input.qty,
      outcome: 'COMMITTED',
      detail: `${input.volunteerName} claimed ${input.qty} ${bundle.category} for ${req.shelterName}`,
    });

    return { claim: clone(claim), replayed: false };
  }

  async advanceClaimStatus(
    claimId: string,
    nextStatus: Extract<ClaimStatus, 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RELEASED'>,
    actorId: string,
  ): Promise<Claim> {
    const claim = this.claims.get(claimId);
    if (!claim) throw new NotFoundError(`Claim ${claimId} not found`);

    const bundle = this.bundles.get(claim.bundleId);
    const req = this.requests.get(claim.requestId);
    if (!bundle || !req) throw new NotFoundError('Linked bundle or shelter request missing');

    if (nextStatus === 'DELIVERED') {
      const deliverable = Math.max(0, claim.qty - claim.surplusQty);
      const returnedSurplus = claim.qty - deliverable;
      bundle.reservedQty = Math.max(0, bundle.reservedQty - claim.qty);
      if (returnedSurplus > 0) {
        bundle.availableQty += returnedSurplus;
        bundle.version += 1;
        req.allocatedQty = Math.max(0, req.allocatedQty - returnedSurplus);
      }
      req.deliveredQty += deliverable;
      req.needStatus = deriveNeedStatus(
        req.needQty,
        req.allocatedQty,
        req.deliveredQty,
        req.needStatus === 'CANCELLED',
      );
      req.needVersion += 1;
      claim.surplusQty = 0;
      claim.rerouteRequired = false;
    } else if (nextStatus === 'RELEASED') {
      bundle.reservedQty = Math.max(0, bundle.reservedQty - claim.qty);
      bundle.availableQty += claim.qty;
      bundle.version += 1;
      req.allocatedQty = Math.max(0, req.allocatedQty - claim.qty);
      req.needStatus = deriveNeedStatus(
        req.needQty,
        req.allocatedQty,
        req.deliveredQty,
        req.needStatus === 'CANCELLED',
      );
      req.needVersion += 1;
      claim.surplusQty = 0;
      claim.rerouteRequired = false;
    }

    claim.status = nextStatus;
    claim.version += 1;
    claim.updatedAt = new Date().toISOString();

    this.pushLedger({
      txId: `tx-${randomUUID().slice(0, 8)}`,
      action: 'CLAIM_STATUS_CHANGED',
      actorId,
      entityId: claim.claimId,
      delta: nextStatus === 'RELEASED' ? claim.qty : 0,
      outcome: 'COMMITTED',
      detail: `Claim ${claim.claimId} moved to ${nextStatus}`,
    });

    return clone(claim);
  }

  async updateShelterNeedAtomic(
    requestId: string,
    newNeedQty: number,
    cancel: boolean,
    actorId: string,
  ): Promise<ShelterUpdateResult> {
    const req = this.requests.get(requestId);
    if (!req) throw new NotFoundError(`ShelterRequest ${requestId} not found`);

    const targetQty = cancel ? 0 : newNeedQty;
    req.needQty = targetQty;
    req.needStatus = deriveNeedStatus(targetQty, req.allocatedQty, req.deliveredQty, cancel);
    req.needVersion += 1;

    const activeClaims = [...this.claims.values()].filter(
      (c) =>
        c.requestId === requestId &&
        (c.status === 'CLAIMED' || c.status === 'PICKED_UP' || c.status === 'IN_TRANSIT'),
    );

    let excess = Math.max(0, req.allocatedQty - targetQty);
    const impactedClaims: Claim[] = [];

    for (const claim of activeClaims) {
      if (excess <= 0) {
        claim.surplusQty = 0;
        claim.rerouteRequired = false;
        continue;
      }
      const claimSurplus = Math.min(claim.qty, excess);
      claim.surplusQty = claimSurplus;
      claim.rerouteRequired = claimSurplus > 0;
      claim.updatedAt = new Date().toISOString();
      excess -= claimSurplus;
      impactedClaims.push(clone(claim));
    }

    this.pushLedger({
      txId: `tx-${randomUUID().slice(0, 8)}`,
      action: 'SHELTER_NEED_UPDATED',
      actorId,
      entityId: req.requestId,
      delta: targetQty,
      outcome: 'COMMITTED',
      detail: cancel
        ? `${req.shelterName} cancelled need; ${impactedClaims.length} active claim(s) flagged for reroute`
        : `${req.shelterName} updated need to ${targetQty}; ${impactedClaims.length} active claim(s) flagged for reroute`,
    });

    return {
      request: clone(req),
      impactedClaims,
    };
  }

  async reallocateClaimAtomic(
    claimId: string,
    targetRequestId: string,
    actorId: string,
  ): Promise<ReallocateResult> {
    const claim = this.claims.get(claimId);
    if (!claim) throw new NotFoundError(`Claim ${claimId} not found`);
    if (!claim.rerouteRequired || claim.surplusQty <= 0) {
      throw new ValidationError(`Claim ${claimId} has no surplus requiring reallocation`);
    }

    const oldReq = this.requests.get(claim.requestId);
    const newReq = this.requests.get(targetRequestId);
    if (!oldReq || !newReq) throw new NotFoundError('Origin or target shelter request not found');
    if (newReq.category !== claim.category) {
      throw new ValidationError(
        `Target shelter needs ${newReq.category}, claim carries ${claim.category}`,
      );
    }
    if (newReq.needStatus === 'CANCELLED' || newReq.needStatus === 'FULFILLED') {
      throw new ConflictError(`Target shelter ${newReq.shelterName} is ${newReq.needStatus}`);
    }

    const transferQty = claim.surplusQty;
    const keptForOld = claim.qty - transferQty;

    oldReq.allocatedQty = Math.max(0, oldReq.allocatedQty - transferQty);
    oldReq.needStatus = deriveNeedStatus(
      oldReq.needQty,
      oldReq.allocatedQty,
      oldReq.deliveredQty,
      oldReq.needStatus === 'CANCELLED',
    );
    oldReq.needVersion += 1;

    if (keptForOld === 0) {
      claim.status = 'REALLOCATED';
    } else {
      claim.qty = keptForOld;
    }
    claim.surplusQty = 0;
    claim.rerouteRequired = false;
    claim.version += 1;
    claim.updatedAt = new Date().toISOString();

    const nowIso = new Date().toISOString();
    const newClaim: Claim = {
      claimId: `clm-${randomUUID().slice(0, 8)}`,
      volunteerId: claim.volunteerId,
      volunteerName: claim.volunteerName,
      cpId: claim.cpId,
      bundleId: claim.bundleId,
      requestId: newReq.requestId,
      shelterId: newReq.shelterId,
      category: claim.category,
      qty: transferQty,
      status: claim.status === 'REALLOCATED' ? 'IN_TRANSIT' : claim.status,
      surplusQty: 0,
      rerouteRequired: false,
      expiresAt: claim.expiresAt,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    newReq.allocatedQty += transferQty;
    newReq.needStatus = deriveNeedStatus(newReq.needQty, newReq.allocatedQty, newReq.deliveredQty, false);
    newReq.needVersion += 1;
    this.claims.set(newClaim.claimId, newClaim);

    this.pushLedger({
      txId: `tx-${randomUUID().slice(0, 8)}`,
      action: 'CLAIM_REALLOCATED',
      actorId,
      entityId: newClaim.claimId,
      delta: transferQty,
      outcome: 'COMMITTED',
      detail: `Rerouted ${transferQty} ${claim.category} from ${oldReq.shelterName} to ${newReq.shelterName}`,
    });

    return {
      releasedClaim: clone(claim),
      newClaim: clone(newClaim),
    };
  }

  async createBundleAtomic(input: CreateBundleInput): Promise<StockBundle> {
    if (!this.collectionPoints.some((cp) => cp.cpId === input.cpId)) {
      throw new NotFoundError(`CollectionPoint ${input.cpId} not found`);
    }
    const bundle: StockBundle = {
      bundleId: `bnd-${randomUUID().slice(0, 8)}`,
      cpId: input.cpId,
      category: input.category,
      size: input.size,
      label: input.label,
      availableQty: input.qty,
      reservedQty: 0,
      version: 1,
    };
    this.bundles.set(bundle.bundleId, bundle);
    this.pushLedger({
      txId: `tx-${randomUUID().slice(0, 8)}`,
      action: 'STOCK_ADDED',
      actorId: input.actorId,
      entityId: bundle.bundleId,
      delta: input.qty,
      outcome: 'COMMITTED',
      detail: `Logged ${input.qty} ${input.category} (${input.label}) at ${input.cpId}`,
    });
    return clone(bundle);
  }

  async createShelterRequestAtomic(input: CreateShelterRequestInput): Promise<ShelterRequest> {
    const req: ShelterRequest = {
      requestId: `req-${randomUUID().slice(0, 8)}`,
      shelterId: `sh-${randomUUID().slice(0, 8)}`,
      shelterName: input.shelterName,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      category: input.category,
      needQty: input.needQty,
      allocatedQty: 0,
      deliveredQty: 0,
      urgency: input.urgency,
      needStatus: 'OPEN',
      needVersion: 1,
    };
    this.requests.set(req.requestId, req);
    this.pushLedger({
      txId: `tx-${randomUUID().slice(0, 8)}`,
      action: 'SHELTER_REQUEST_CREATED',
      actorId: input.actorId,
      entityId: req.requestId,
      delta: input.needQty,
      outcome: 'COMMITTED',
      detail: `${req.shelterName} requested ${req.needQty} ${req.category} (${req.urgency})`,
    });
    return clone(req);
  }
}
