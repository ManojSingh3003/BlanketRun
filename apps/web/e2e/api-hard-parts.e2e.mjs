import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { apiJson, ROOT, startApiTarget } from './helpers.mjs';

test('API E2E: healthz, claim updates stock+version, concurrent race returns 201 vs 409, and mid-route reroute reallocates atomically', async (t) => {
  const api = await startApiTarget();
  t.after(async () => {
    await api.close();
  });

  // 1. Health & CORS baseline
  const health = await apiJson(api.baseUrl, '/healthz');
  assert.equal(health.status, 200);
  assert.equal(health.data?.ok, true);
  assert.ok(health.headers.get('access-control-allow-origin'));

  // 2. Claiming a bundle updates stock & version + idempotent replay protection
  const reset1 = await apiJson(api.baseUrl, '/api/demo/reset', { method: 'POST', role: 'COORDINATOR' });
  assert.equal(reset1.status, 200);

  const idemKey = `e2e-idem-${randomUUID()}`;
  const claimPayload = {
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna-blankets',
    qty: 5,
    expectedBundleVersion: 1,
    volunteerId: 'vol-e2e-1',
    volunteerName: 'E2E Volunteer 1',
    idempotencyKey: idemKey,
  };

  const created = await apiJson(api.baseUrl, '/api/claims', {
    method: 'POST',
    body: claimPayload,
    role: 'VOLUNTEER',
  });
  assert.equal(created.status, 201);
  assert.equal(created.data?.replayed, false);
  assert.equal(created.data?.claim?.status, 'CLAIMED');

  const replayed = await apiJson(api.baseUrl, '/api/claims', {
    method: 'POST',
    body: claimPayload,
    role: 'VOLUNTEER',
  });
  assert.equal(replayed.status, 200);
  assert.equal(replayed.data?.replayed, true);
  assert.equal(replayed.data?.claim?.claimId, created.data?.claim?.claimId);

  const snapAfterClaim = await apiJson(api.baseUrl, '/api/snapshot');
  assert.equal(snapAfterClaim.status, 200);
  const woolBundle = snapAfterClaim.data.bundles.find((b) => b.bundleId === 'bnd-wool-20');
  assert.equal(woolBundle.availableQty, 15);
  assert.equal(woolBundle.reservedQty, 5);
  assert.equal(woolBundle.version, 2);

  // 3. Hard Part 1: Firing 5 concurrent HTTP claims on same bundle rejects duplicates with 409 Conflict
  const reset2 = await apiJson(api.baseUrl, '/api/demo/reset', { method: 'POST', role: 'COORDINATOR' });
  assert.equal(reset2.status, 200);

  const raceResponses = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      apiJson(api.baseUrl, '/api/claims', {
        method: 'POST',
        role: 'VOLUNTEER',
        body: {
          cpId: 'cp-north-hub',
          bundleId: 'bnd-fleece-10',
          requestId: 'req-yamuna-blankets',
          qty: 6,
          expectedBundleVersion: 1,
          volunteerId: `vol-racer-${idx}`,
          volunteerName: `Racer ${idx}`,
          idempotencyKey: `e2e-race-${idx}-${randomUUID()}`,
        },
      }),
    ),
  );

  const winners = raceResponses.filter((r) => r.status === 201);
  const conflicts = raceResponses.filter(
    (r) => r.status === 409 && r.data?.code === 'CONFLICT_STALE_VERSION',
  );
  assert.equal(winners.length, 1);
  assert.equal(conflicts.length, 4);

  const snapAfterRace = await apiJson(api.baseUrl, '/api/snapshot');
  const fleeceBundle = snapAfterRace.data.bundles.find((b) => b.bundleId === 'bnd-fleece-10');
  assert.equal(fleeceBundle.availableQty, 4);
  assert.equal(fleeceBundle.reservedQty, 6);
  assert.equal(fleeceBundle.version, 2);

  // Also check built-in race endpoint
  const raceSim = await apiJson(api.baseUrl, '/api/demo/race', {
    method: 'POST',
    role: 'COORDINATOR',
    body: {
      bundleId: 'bnd-wool-20',
      requestId: 'req-oldcity-blankets',
      qtyPerVolunteer: 3,
      competitorCount: 5,
    },
  });
  assert.equal(raceSim.status, 200);
  assert.equal(raceSim.data.succeeded, 1);
  assert.equal(raceSim.data.conflicts, 4);

  // 4. Hard Part 2: Mid-route shelter cut triggers SURPLUS_REROUTE_REQUIRED and 1-tap reallocation succeeds
  const reset3 = await apiJson(api.baseUrl, '/api/demo/reset', { method: 'POST', role: 'COORDINATOR' });
  assert.equal(reset3.status, 200);

  const transitClaim = await apiJson(api.baseUrl, '/api/claims', {
    method: 'POST',
    role: 'VOLUNTEER',
    body: {
      cpId: 'cp-north-hub',
      bundleId: 'bnd-wool-20',
      requestId: 'req-yamuna-blankets',
      qty: 12,
      expectedBundleVersion: 1,
      volunteerId: 'vol-reroute',
      volunteerName: 'Reroute Runner',
      idempotencyKey: `e2e-transit-${randomUUID()}`,
    },
  });
  assert.equal(transitClaim.status, 201);
  const claimId = transitClaim.data.claim.claimId;

  const picked = await apiJson(api.baseUrl, `/api/claims/${claimId}/status`, {
    method: 'PATCH',
    role: 'VOLUNTEER',
    body: { nextStatus: 'PICKED_UP', actorId: 'vol-reroute' },
  });
  assert.equal(picked.status, 200);

  const inTransit = await apiJson(api.baseUrl, `/api/claims/${claimId}/status`, {
    method: 'PATCH',
    role: 'VOLUNTEER',
    body: { nextStatus: 'IN_TRANSIT', actorId: 'vol-reroute' },
  });
  assert.equal(inTransit.status, 200);

  const shelterCut = await apiJson(api.baseUrl, '/api/shelters/requests/req-yamuna-blankets', {
    method: 'PATCH',
    role: 'SHELTER',
    body: { newNeedQty: 4, actorId: 'shelter-yamuna' },
  });
  assert.equal(shelterCut.status, 200);

  const snapReroute = await apiJson(api.baseUrl, '/api/snapshot');
  assert.equal(snapReroute.status, 200);
  assert.equal(snapReroute.data.rerouteSuggestions.length, 1);
  assert.equal(snapReroute.data.rerouteSuggestions[0].claimId, claimId);
  assert.equal(snapReroute.data.rerouteSuggestions[0].surplusQty, 8);
  assert.equal(snapReroute.data.rerouteSuggestions[0].fromRequestId, 'req-yamuna-blankets');
  assert.equal(
    snapReroute.data.rerouteSuggestions[0].candidates[0]?.requestId,
    'req-oldcity-blankets',
  );
  const flaggedClaim = snapReroute.data.claims.find((c) => c.claimId === claimId);
  assert.equal(flaggedClaim?.surplusQty, 8);
  assert.equal(flaggedClaim?.rerouteRequired, true);

  const reallocated = await apiJson(api.baseUrl, `/api/claims/${claimId}/reallocate`, {
    method: 'POST',
    role: 'VOLUNTEER',
    body: { targetRequestId: 'req-oldcity-blankets', actorId: 'vol-reroute' },
  });
  assert.equal(reallocated.status, 200);

  const snapFinal = await apiJson(api.baseUrl, '/api/snapshot');
  const yamuna = snapFinal.data.shelterRequests.find((r) => r.requestId === 'req-yamuna-blankets');
  const oldCity = snapFinal.data.shelterRequests.find((r) => r.requestId === 'req-oldcity-blankets');
  assert.equal(yamuna.allocatedQty, 4);
  assert.equal(oldCity.allocatedQty, 8);
  assert.equal(snapFinal.data.rerouteSuggestions.length, 0);
  assert.ok(snapFinal.data.ledger.some((e) => e.action === 'CLAIM_REALLOCATED'));

  // Verify App.tsx mounts all 4 Member 3 panels and RerouteBanner renders SURPLUS_REROUTE_REQUIRED
  const appSource = fs.readFileSync(path.join(ROOT, 'apps', 'web', 'src', 'App.tsx'), 'utf8');
  const rerouteSource = fs.readFileSync(
    path.join(ROOT, 'apps', 'web', 'src', 'features', 'reroute', 'RerouteBanner.tsx'),
    'utf8',
  );
  assert.match(appSource, /<RerouteBanner\b/);
  assert.match(appSource, /<ClaimsPanel\b/);
  assert.match(appSource, /<RaceDemoPanel\b/);
  assert.match(appSource, /<LedgerPanel\b/);
  assert.match(rerouteSource, /SURPLUS_REROUTE_REQUIRED/);

  // 5. Two-sided live intake (log donation + post shelter need)
  const addBundle = await apiJson(api.baseUrl, '/api/bundles', {
    method: 'POST',
    role: 'COORDINATOR',
    body: {
      cpId: 'cp-north-hub',
      category: 'thermals',
      size: 'Adult M/L',
      label: 'E2E Thermal Pack',
      qty: 10,
      actorId: 'coord-ops',
    },
  });
  assert.equal(addBundle.status, 201);
  assert.equal(addBundle.data?.availableQty, 10);

  const addReq = await apiJson(api.baseUrl, '/api/shelters/requests', {
    method: 'POST',
    role: 'SHELTER',
    body: {
      shelterName: 'E2E Anand Vihar Shelter',
      address: 'ISBT Transit Block C',
      lat: 28.6469,
      lng: 77.316,
      category: 'thermals',
      needQty: 8,
      urgency: 'HIGH',
      actorId: 'shelter-admin',
    },
  });
  assert.equal(addReq.status, 201);
  assert.equal(addReq.data?.needStatus, 'OPEN');

  // 6. Trust boundary validation
  const badClaim = await apiJson(api.baseUrl, '/api/claims', {
    method: 'POST',
    body: { qty: -1 },
  });
  assert.equal(badClaim.status, 400);

  const missingRoute = await apiJson(api.baseUrl, '/api/does-not-exist');
  assert.equal(missingRoute.status, 404);
});
