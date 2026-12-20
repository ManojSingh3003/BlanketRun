import {
  computeRerouteSuggestions,
  type ClaimStatus,
  type CreateBundleInput,
  type CreateClaimInput,
  type CreateShelterRequestInput,
  type RaceSimulationInput,
  type RaceSimulationResult,
  type SnapshotResponse,
} from '@blanketrun/shared';
import { ConflictError, ValidationError } from './errors.js';
import type { ClaimMutationResult, StockRepository } from './ports.js';

const ALLOWED_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  CLAIMED: ['PICKED_UP', 'RELEASED'],
  PICKED_UP: ['IN_TRANSIT', 'DELIVERED', 'RELEASED'],
  IN_TRANSIT: ['DELIVERED', 'RELEASED'],
  DELIVERED: [],
  REALLOCATED: [],
  RELEASED: [],
};

export class BlanketRunService {
  constructor(private readonly repo: StockRepository) {}

  async getSnapshot(): Promise<SnapshotResponse> {
    const data = await this.repo.getSnapshot();
    const rerouteSuggestions = computeRerouteSuggestions(data.claims, data.shelterRequests);
    return {
      ...data,
      rerouteSuggestions,
    };
  }

  async claimBundle(input: CreateClaimInput): Promise<ClaimMutationResult> {
    return this.repo.createClaimAtomic(input);
  }

  async advanceClaimStatus(
    claimId: string,
    nextStatus: Extract<ClaimStatus, 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RELEASED'>,
    actorId: string,
  ) {
    const snap = await this.repo.getSnapshot();
    const current = snap.claims.find((c) => c.claimId === claimId);
    if (current && !ALLOWED_TRANSITIONS[current.status].includes(nextStatus)) {
      throw new ValidationError(
        `Invalid claim transition from ${current.status} to ${nextStatus}`,
      );
    }
    return this.repo.advanceClaimStatus(claimId, nextStatus, actorId);
  }

  async updateShelterNeed(
    requestId: string,
    newNeedQty: number,
    cancel: boolean,
    actorId: string,
  ) {
    return this.repo.updateShelterNeedAtomic(requestId, newNeedQty, cancel, actorId);
  }

  async reallocateClaim(claimId: string, targetRequestId: string, actorId: string) {
    return this.repo.reallocateClaimAtomic(claimId, targetRequestId, actorId);
  }

  async createBundle(input: CreateBundleInput) {
    return this.repo.createBundleAtomic(input);
  }

  async createShelterRequest(input: CreateShelterRequestInput) {
    return this.repo.createShelterRequestAtomic(input);
  }

  /**
   * Executes real concurrent claim attempts against the same StockBundle version
   * so judges can observe atomic locking (1 winner, N-1 409 Conflicts) live.
   */
  async simulateRace(input: RaceSimulationInput): Promise<RaceSimulationResult> {
    const snap = await this.repo.getSnapshot();
    const bundle = snap.bundles.find((b) => b.bundleId === input.bundleId);
    if (!bundle) {
      throw new ValidationError(`Unknown bundleId: ${input.bundleId}`);
    }

    const expectedVersion = bundle.version;
    const attempts = Array.from({ length: input.competitorCount }, (_, idx) => {
      const volunteerId = `vol-race-${idx + 1}`;
      return this.repo
        .createClaimAtomic({
          cpId: bundle.cpId,
          bundleId: bundle.bundleId,
          requestId: input.requestId,
          qty: input.qtyPerVolunteer,
          expectedBundleVersion: expectedVersion,
          volunteerId,
          volunteerName: `Volunteer #${idx + 1}`,
          idempotencyKey: `race-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
        })
        .then(() => ({
          volunteerId,
          status: 'COMMITTED' as const,
          httpStatus: 201 as const,
          message: `Atomic lock won (expected v${expectedVersion})`,
        }))
        .catch((err: unknown) => {
          if (err instanceof ConflictError) {
            return {
              volunteerId,
              status: 'CONFLICT_REJECTED' as const,
              httpStatus: 409 as const,
              message: err.message,
            };
          }
          throw err;
        });
    });

    const outcomes = await Promise.all(attempts);
    const after = await this.repo.getSnapshot();
    const updatedBundle = after.bundles.find((b) => b.bundleId === input.bundleId) ?? bundle;

    return {
      bundleId: input.bundleId,
      attempted: outcomes.length,
      succeeded: outcomes.filter((o) => o.status === 'COMMITTED').length,
      conflicts: outcomes.filter((o) => o.status === 'CONFLICT_REJECTED').length,
      finalAvailableQty: updatedBundle.availableQty,
      finalReservedQty: updatedBundle.reservedQty,
      finalVersion: updatedBundle.version,
      outcomes,
    };
  }

  async resetDemoState(): Promise<void> {
    await this.repo.resetDemoState();
  }
}

