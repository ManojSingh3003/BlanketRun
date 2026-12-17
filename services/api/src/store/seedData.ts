import type {
  Claim,
  CollectionPoint,
  LedgerEvent,
  ShelterRequest,
  StockBundle,
} from '@blanketrun/shared';

export interface SeedState {
  collectionPoints: CollectionPoint[];
  bundles: StockBundle[];
  shelterRequests: ShelterRequest[];
  claims: Claim[];
  ledger: LedgerEvent[];
}

export function createInitialSeed(): SeedState {
  const now = new Date().toISOString();
  return {
    collectionPoints: [
      {
        cpId: 'cp-north-hub',
        name: 'North Campus Drop Point',
        address: 'Sector 14 Community Hall',
        lat: 28.6448,
        lng: 77.2167,
      },
      {
        cpId: 'cp-central-station',
        name: 'Central Metro Drive Locker',
        address: 'Gate 3 Winter Booth',
        lat: 28.6328,
        lng: 77.2197,
      },
    ],
    bundles: [
      {
        bundleId: 'bnd-wool-20',
        cpId: 'cp-north-hub',
        category: 'blankets',
        size: 'Heavy Wool (Adult)',
        label: 'Wool Blankets — Pack A',
        availableQty: 20,
        reservedQty: 0,
        version: 1,
      },
      {
        bundleId: 'bnd-fleece-10',
        cpId: 'cp-north-hub',
        category: 'blankets',
        size: 'Thermal Fleece',
        label: 'Last-Mile Fleece Stack',
        availableQty: 10,
        reservedQty: 0,
        version: 1,
      },
      {
        bundleId: 'bnd-jackets-15',
        cpId: 'cp-central-station',
        category: 'jackets',
        size: 'Mixed M/L/XL',
        label: 'Puffer Jackets — Crate 2',
        availableQty: 15,
        reservedQty: 0,
        version: 1,
      },
    ],
    shelterRequests: [
      {
        requestId: 'req-yamuna-blankets',
        shelterId: 'sh-yamuna',
        shelterName: 'Yamuna Night Shelter #4',
        address: 'Ring Road East Block',
        lat: 28.6512,
        lng: 77.241,
        category: 'blankets',
        needQty: 16,
        allocatedQty: 0,
        deliveredQty: 0,
        urgency: 'HIGH',
        needStatus: 'OPEN',
        needVersion: 1,
      },
      {
        requestId: 'req-oldcity-blankets',
        shelterId: 'sh-oldcity',
        shelterName: 'Kashmere Winter Refuge',
        address: 'ISBT Relief Wing',
        lat: 28.667,
        lng: 77.228,
        category: 'blankets',
        needQty: 14,
        allocatedQty: 0,
        deliveredQty: 0,
        urgency: 'HIGH',
        needStatus: 'OPEN',
        needVersion: 1,
      },
      {
        requestId: 'req-south-jackets',
        shelterId: 'sh-south',
        shelterName: 'Nizamuddin Warmth Center',
        address: 'Station Road Annex',
        lat: 28.5892,
        lng: 77.2507,
        category: 'jackets',
        needQty: 12,
        allocatedQty: 0,
        deliveredQty: 0,
        urgency: 'MEDIUM',
        needStatus: 'OPEN',
        needVersion: 1,
      },
    ],
    claims: [],
    ledger: [
      {
        eventId: 'evt-init-1',
        txId: 'tx-seed',
        action: 'CLAIM_CREATED',
        actorId: 'system-seed',
        entityId: 'BlanketRun',
        delta: 0,
        outcome: 'COMMITTED',
        detail: 'Seeded initial winter collection points and shelter requests',
        timestamp: now,
      },
    ],
  };
}

