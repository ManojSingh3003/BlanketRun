import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CreateClaimInputSchema,
  computeRerouteSuggestions,
  haversineDistanceKm,
  type Claim,
  type ShelterRequest,
} from '../src/index.js';

test('CreateClaimInputSchema enforces positive qty, version, and idempotencyKey', () => {
  const valid = CreateClaimInputSchema.safeParse({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna',
    qty: 5,
    expectedBundleVersion: 1,
    volunteerId: 'vol-1',
    volunteerName: 'Asha',
    idempotencyKey: 'idem-12345678',
  });
  assert.equal(valid.success, true);

  const invalid = CreateClaimInputSchema.safeParse({
    cpId: 'cp-north-hub',
    bundleId: 'bnd-wool-20',
    requestId: 'req-yamuna',
    qty: 0,
    expectedBundleVersion: 0,
    volunteerId: 'vol-1',
    volunteerName: 'Asha',
    idempotencyKey: 'short',
  });
  assert.equal(invalid.success, false);
});

test('haversineDistanceKm returns accurate great-circle distance', () => {
  const d = haversineDistanceKm({ lat: 28.6512, lng: 77.241 }, { lat: 28.667, lng: 77.228 });
  assert.ok(d > 1.5 && d < 3.0, `Expected ~2.17 km, got ${d}`);
});

test('computeRerouteSuggestions ranks matching open shelters by urgency then distance', () => {
  const claims: Claim[] = [
    {
      claimId: 'clm-1',
      volunteerId: 'vol-1',
      volunteerName: 'Kabir',
      cpId: 'cp-1',
      bundleId: 'bnd-1',
      requestId: 'req-origin',
      shelterId: 'sh-origin',
      category: 'blankets',
      qty: 12,
      status: 'IN_TRANSIT',
      surplusQty: 8,
      rerouteRequired: true,
      expiresAt: 9999999999,
      version: 2,
      createdAt: '2026-12-17T12:00:00Z',
      updatedAt: '2026-12-17T12:05:00Z',
    },
  ];

  const requests: ShelterRequest[] = [
    {
      requestId: 'req-origin',
      shelterId: 'sh-origin',
      shelterName: 'Origin Shelter',
      address: 'A',
      lat: 28.65,
      lng: 77.24,
      category: 'blankets',
      needQty: 4,
      allocatedQty: 12,
      deliveredQty: 0,
      urgency: 'HIGH',
      needStatus: 'PARTIAL',
      needVersion: 2,
    },
    {
      requestId: 'req-far-high',
      shelterId: 'sh-2',
      shelterName: 'Far High Urgency',
      address: 'B',
      lat: 28.7,
      lng: 77.28,
      category: 'blankets',
      needQty: 10,
      allocatedQty: 0,
      deliveredQty: 0,
      urgency: 'HIGH',
      needStatus: 'OPEN',
      needVersion: 1,
    },
    {
      requestId: 'req-near-high',
      shelterId: 'sh-3',
      shelterName: 'Near High Urgency',
      address: 'C',
      lat: 28.655,
      lng: 77.245,
      category: 'blankets',
      needQty: 8,
      allocatedQty: 0,
      deliveredQty: 0,
      urgency: 'HIGH',
      needStatus: 'OPEN',
      needVersion: 1,
    },
    {
      requestId: 'req-wrong-cat',
      shelterId: 'sh-4',
      shelterName: 'Jackets Only',
      address: 'D',
      lat: 28.651,
      lng: 77.241,
      category: 'jackets',
      needQty: 10,
      allocatedQty: 0,
      deliveredQty: 0,
      urgency: 'HIGH',
      needStatus: 'OPEN',
      needVersion: 1,
    },
  ];

  const suggestions = computeRerouteSuggestions(claims, requests);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0]?.candidates.length, 2);
  assert.equal(suggestions[0]?.candidates[0]?.requestId, 'req-near-high');
  assert.equal(suggestions[0]?.candidates[1]?.requestId, 'req-far-high');
});
