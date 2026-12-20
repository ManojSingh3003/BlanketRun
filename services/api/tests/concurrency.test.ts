import assert from 'node:assert/strict';
import test from 'node:test';
import { BlanketRunService } from '../src/domain/blanketRunService.js';
import { ConflictError } from '../src/domain/errors.js';
import { routeRequest } from '../src/router.js';
import { InMemoryTransactionalRepository } from '../src/store/inMemoryStore.js';

test('10-way concurrent claim race allows exactly 1 winner and rejects 9 with 409 Conflict', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());

  const result = await service.simulateRace({
    bundleId: 'bnd-fleece-10',
    requestId: 'req-yamuna-blankets',
    qtyPerVolunteer: 6,
    competitorCount: 10,
  });

  assert.equal(result.attempted, 10);
  assert.equal(result.succeeded, 1);
  assert.equal(result.conflicts, 9);
  assert.equal(result.finalAvailableQty, 4);
  assert.equal(result.finalReservedQty, 6);
  assert.equal(result.finalVersion, 2);
});

test('idempotencyKey prevents duplicate deduction on retry', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());

  const first = await service.claimBundle({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna-blankets',
    qty: 5,
    expectedBundleVersion: 1,
    volunteerId: 'vol-asha',
    volunteerName: 'Asha',
    idempotencyKey: 'idem-asha-001',
  });

  const retry = await service.claimBundle({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna-blankets',
    qty: 5,
    expectedBundleVersion: 1,
    volunteerId: 'vol-asha',
    volunteerName: 'Asha',
    idempotencyKey: 'idem-asha-001',
  });

  assert.equal(first.replayed, false);
  assert.equal(retry.replayed, true);
  assert.equal(first.claim.claimId, retry.claim.claimId);

  const snap = await service.getSnapshot();
  const bundle = snap.bundles.find((b) => b.bundleId === 'bnd-wool-20');
  assert.equal(bundle?.availableQty, 15);
});

test('mid-route shelter need reduction flags IN_TRANSIT surplus and reallocates atomically', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());

  const { claim } = await service.claimBundle({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna-blankets',
    qty: 12,
    expectedBundleVersion: 1,
    volunteerId: 'vol-kabir',
    volunteerName: 'Kabir',
    idempotencyKey: 'idem-kabir-001',
  });

  await service.advanceClaimStatus(claim.claimId, 'PICKED_UP', 'vol-kabir');
  await service.advanceClaimStatus(claim.claimId, 'IN_TRANSIT', 'vol-kabir');

  const update = await service.updateShelterNeed('req-yamuna-blankets', 4, false, 'shelter-yamuna');
  assert.equal(update.impactedClaims.length, 1);
  assert.equal(update.impactedClaims[0]?.surplusQty, 8);
  assert.equal(update.impactedClaims[0]?.rerouteRequired, true);

  const snapBefore = await service.getSnapshot();
  assert.equal(snapBefore.rerouteSuggestions.length, 1);
  assert.equal(snapBefore.rerouteSuggestions[0]?.candidates[0]?.requestId, 'req-oldcity-blankets');

  const rerouted = await service.reallocateClaim(claim.claimId, 'req-oldcity-blankets', 'vol-kabir');
  assert.equal(rerouted.releasedClaim.qty, 4);
  assert.equal(rerouted.newClaim.qty, 8);
  assert.equal(rerouted.newClaim.requestId, 'req-oldcity-blankets');

  const snapAfter = await service.getSnapshot();
  const oldReq = snapAfter.shelterRequests.find((r) => r.requestId === 'req-yamuna-blankets');
  const newReq = snapAfter.shelterRequests.find((r) => r.requestId === 'req-oldcity-blankets');
  assert.equal(oldReq?.allocatedQty, 4);
  assert.equal(newReq?.allocatedQty, 8);
});

test('stale expectedBundleVersion rejects with ConflictError', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());
  await assert.rejects(
    () =>
      service.claimBundle({
        cpId: 'cp-north-hub',
        bundleId: 'bnd-wool-20',
        requestId: 'req-yamuna-blankets',
        qty: 2,
        expectedBundleVersion: 99,
        volunteerId: 'vol-late',
        volunteerName: 'Late Volunteer',
        idempotencyKey: 'idem-late-001',
      }),
    ConflictError,
  );
});

test('HTTP router enforces zod validation and returns 400 on malformed claims', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());
  const res = await routeRequest(service, {
    method: 'POST',
    path: '/api/claims',
    body: { cpId: 'cp-north-hub', qty: -5 },
  });
  assert.equal(res.statusCode, 400);
  const body = JSON.parse(res.body) as { code: string };
  assert.equal(body.code, 'VALIDATION_ERROR');
});

test('delivering a claim with mid-route surplus conserves stock and fulfills reduced need', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());
  const { claim } = await service.claimBundle({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna-blankets',
    qty: 12,
    expectedBundleVersion: 1,
    volunteerId: 'vol-conserve',
    volunteerName: 'Conserve Runner',
    idempotencyKey: 'idem-conserve-001',
  });

  await service.advanceClaimStatus(claim.claimId, 'PICKED_UP', 'vol-conserve');
  await service.advanceClaimStatus(claim.claimId, 'IN_TRANSIT', 'vol-conserve');
  await service.updateShelterNeed('req-yamuna-blankets', 4, false, 'shelter-yamuna');

  const delivered = await service.advanceClaimStatus(claim.claimId, 'DELIVERED', 'vol-conserve');
  assert.equal(delivered.surplusQty, 0);
  assert.equal(delivered.rerouteRequired, false);

  const snap = await service.getSnapshot();
  const bundle = snap.bundles.find((b) => b.bundleId === 'bnd-wool-20');
  const req = snap.shelterRequests.find((r) => r.requestId === 'req-yamuna-blankets');
  assert.equal(bundle?.availableQty, 16);
  assert.equal(bundle?.reservedQty, 0);
  assert.equal(req?.allocatedQty, 4);
  assert.equal(req?.deliveredQty, 4);
  assert.equal(req?.needStatus, 'FULFILLED');
});

test('POST /api/bundles and POST /api/shelters/requests support live donation and shelter intake', async () => {
  const service = new BlanketRunService(new InMemoryTransactionalRepository());

  const bundleRes = await routeRequest(service, {
    method: 'POST',
    path: '/api/bundles',
    body: {
      cpId: 'cp-north-hub',
      category: 'thermals',
      size: 'Adult M/L',
      label: 'Merino Thermal Sets',
      qty: 18,
      actorId: 'coord-ops',
    },
  });
  assert.equal(bundleRes.statusCode, 201);
  const createdBundle = JSON.parse(bundleRes.body) as { bundleId: string; availableQty: number };
  assert.equal(createdBundle.availableQty, 18);

  const reqRes = await routeRequest(service, {
    method: 'POST',
    path: '/api/shelters/requests',
    body: {
      shelterName: 'Anand Vihar Night Refuge',
      address: 'ISBT Transit Block C',
      lat: 28.6469,
      lng: 77.316,
      category: 'thermals',
      needQty: 15,
      urgency: 'HIGH',
      actorId: 'shelter-admin',
    },
  });
  assert.equal(reqRes.statusCode, 201);
  const createdReq = JSON.parse(reqRes.body) as { requestId: string; needStatus: string };
  assert.equal(createdReq.needStatus, 'OPEN');

  const snap = await service.getSnapshot();
  assert.ok(snap.bundles.some((b) => b.bundleId === createdBundle.bundleId));
  assert.ok(snap.shelterRequests.some((r) => r.requestId === createdReq.requestId));
  assert.ok(snap.ledger.some((l) => l.action === 'STOCK_ADDED'));
  assert.ok(snap.ledger.some((l) => l.action === 'SHELTER_REQUEST_CREATED'));
});
