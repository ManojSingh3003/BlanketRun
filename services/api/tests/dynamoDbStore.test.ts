import assert from 'node:assert/strict';
import test from 'node:test';
import { marshall } from '@aws-sdk/util-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { ConflictError, ValidationError } from '../src/domain/errors.js';
import { handler as lambdaHandler } from '../src/handlers/lambda.js';
import { processShelterStreamRecords } from '../src/handlers/stream.js';
import { DynamoDbStockRepository } from '../src/store/dynamoDbStore.js';

function createMockDocClient(responder: (cmd: { input?: unknown; constructor: { name: string } }) => Promise<unknown>) {
  const sent: Array<{ name: string; input: unknown }> = [];
  const doc = {
    send: async (cmd: { input?: unknown; constructor: { name: string } }) => {
      sent.push({ name: cmd.constructor.name, input: cmd.input });
      return responder(cmd);
    },
  } as unknown as DynamoDBDocumentClient;
  return { doc, sent };
}

test('DynamoDbStockRepository createClaimAtomic builds TransactWriteCommand and maps TransactionCanceledException to 409', async () => {
  const { doc, sent } = createMockDocClient(async (cmd) => {
    if (cmd.constructor.name === 'GetCommand') {
      const key = (cmd.input as { Key: { PK: string } }).Key;
      if (key.PK.startsWith('IDEMP#')) return { Item: undefined };
      if (key.PK.startsWith('CP#')) {
        return { Item: { data: { bundleId: 'bnd-1', cpId: 'cp-1', category: 'blankets', availableQty: 10, reservedQty: 0, version: 1 } } };
      }
      if (key.PK.startsWith('REQ#')) {
        return { Item: { data: { requestId: 'req-1', shelterId: 'sh-1', shelterName: 'Yamuna', category: 'blankets', needQty: 10, allocatedQty: 0, deliveredQty: 0, needStatus: 'OPEN', needVersion: 1 } } };
      }
    }
    if (cmd.constructor.name === 'TransactWriteCommand') {
      const err = new Error('Transaction cancelled');
      err.name = 'TransactionCanceledException';
      throw err;
    }
    return {};
  });

  const repo = new DynamoDbStockRepository('BlanketRunTable', undefined, doc);
  await assert.rejects(
    () =>
      repo.createClaimAtomic({
        cpId: 'cp-1',
        bundleId: 'bnd-1',
        requestId: 'req-1',
        qty: 4,
        expectedBundleVersion: 1,
        volunteerId: 'vol-1',
        volunteerName: 'Asha',
        idempotencyKey: 'idem-dynamo-001',
      }),
    ConflictError,
  );

  const txCall = sent.find((c) => c.name === 'TransactWriteCommand');
  assert.ok(txCall, 'Expected TransactWriteCommand to be dispatched');
  const conflictLedgerCall = sent.find((c) => c.name === 'PutCommand');
  assert.ok(conflictLedgerCall, 'Expected CONFLICT_REJECTED LedgerEvent PutCommand on 409');
});

test('DynamoDbStockRepository getSnapshot paginates and sorts entities deterministically', async () => {
  let calls = 0;
  const { doc } = createMockDocClient(async (cmd) => {
    if (cmd.constructor.name === 'ScanCommand') {
      calls += 1;
      if (calls === 1) {
        return {
          Items: [
            { entityType: 'COLLECTION_POINT', data: { cpId: 'cp-b', name: 'B', address: 'B', lat: 28.6, lng: 77.2 } },
          ],
          LastEvaluatedKey: { PK: 'CP#cp-b', SK: 'META' },
        };
      }
      return {
        Items: [
          { entityType: 'COLLECTION_POINT', data: { cpId: 'cp-a', name: 'A', address: 'A', lat: 28.6, lng: 77.2 } },
        ],
      };
    }
    return {};
  });

  const repo = new DynamoDbStockRepository('BlanketRunTable', undefined, doc);
  const snap = await repo.getSnapshot();
  assert.equal(calls, 2);
  assert.deepEqual(
    snap.collectionPoints.map((cp) => cp.cpId),
    ['cp-a', 'cp-b'],
  );
});

test('DynamoDbStockRepository rejects mismatched item categories with 400 ValidationError', async () => {
  const { doc } = createMockDocClient(async (cmd) => {
    const key = (cmd.input as { Key: { PK: string } }).Key;
    if (key.PK.startsWith('IDEMP#')) return { Item: undefined };
    if (key.PK.startsWith('CP#')) {
      return { Item: { data: { bundleId: 'bnd-1', cpId: 'cp-1', category: 'jackets', availableQty: 10, reservedQty: 0, version: 1 } } };
    }
    return { Item: { data: { requestId: 'req-1', shelterId: 'sh-1', shelterName: 'Yamuna', category: 'blankets', needQty: 10, allocatedQty: 0, deliveredQty: 0, needStatus: 'OPEN', needVersion: 1 } } };
  });

  const repo = new DynamoDbStockRepository('BlanketRunTable', undefined, doc);
  await assert.rejects(
    () =>
      repo.createClaimAtomic({
        cpId: 'cp-1',
        bundleId: 'bnd-1',
        requestId: 'req-1',
        qty: 2,
        expectedBundleVersion: 1,
        volunteerId: 'vol-1',
        volunteerName: 'Asha',
        idempotencyKey: 'idem-dynamo-002',
      }),
    ValidationError,
  );
});

test('DynamoDbStockRepository advanceClaimStatus DELIVERED marks ShelterRequest FULFILLED when fully delivered', async () => {
  const { doc, sent } = createMockDocClient(async (cmd) => {
    if (cmd.constructor.name === 'GetCommand') {
      const key = (cmd.input as { Key: { PK: string } }).Key;
      if (key.PK.startsWith('CLAIM#')) {
        return {
          Item: {
            data: {
              claimId: 'clm-1',
              volunteerId: 'vol-1',
              volunteerName: 'Asha',
              cpId: 'cp-1',
              bundleId: 'bnd-1',
              requestId: 'req-1',
              shelterId: 'sh-1',
              category: 'blankets',
              qty: 10,
              status: 'IN_TRANSIT',
              surplusQty: 0,
              rerouteRequired: false,
              expiresAt: 9999999999,
              version: 2,
              createdAt: '2026-12-17T00:00:00Z',
              updatedAt: '2026-12-17T00:00:00Z',
            },
          },
        };
      }
      return {
        Item: {
          data: {
            requestId: 'req-1',
            shelterId: 'sh-1',
            shelterName: 'Yamuna',
            category: 'blankets',
            needQty: 10,
            allocatedQty: 10,
            deliveredQty: 0,
            needStatus: 'PARTIAL',
            needVersion: 2,
          },
        },
      };
    }
    return {};
  });

  const repo = new DynamoDbStockRepository('BlanketRunTable', undefined, doc);
  const updated = await repo.advanceClaimStatus('clm-1', 'DELIVERED', 'vol-1');
  assert.equal(updated.status, 'DELIVERED');

  const tx = sent.find((c) => c.name === 'TransactWriteCommand')?.input as {
    TransactItems: Array<{ Update?: { ExpressionAttributeValues?: Record<string, unknown> } }>;
  };
  const reqUpdate = tx.TransactItems[3]?.Update;
  assert.equal(reqUpdate?.ExpressionAttributeValues?.[':st'], 'FULFILLED');
});

test('processShelterStreamRecords flags mid-route surplus on MODIFY events', () => {
  const alerts = processShelterStreamRecords([
    {
      eventName: 'MODIFY',
      dynamodb: {
        OldImage: marshall({
          entityType: 'SHELTER_REQUEST',
          data: {
            requestId: 'req-yamuna-blankets',
            shelterName: 'Yamuna Night Shelter #4',
            needQty: 16,
            allocatedQty: 12,
            needStatus: 'PARTIAL',
          },
        }),
        NewImage: marshall({
          entityType: 'SHELTER_REQUEST',
          data: {
            requestId: 'req-yamuna-blankets',
            shelterName: 'Yamuna Night Shelter #4',
            needQty: 4,
            allocatedQty: 12,
            needStatus: 'PARTIAL',
          },
        }),
      },
    },
  ]);

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]?.surplusQty, 8);
  assert.equal(alerts[0]?.cancelled, false);
});

test('lambda handler rejects malformed JSON body with 400', async () => {
  const res = await lambdaHandler({
    rawPath: '/api/claims',
    requestContext: { http: { method: 'POST', path: '/api/claims' } },
    body: '{bad-json',
  });
  assert.equal(res.statusCode, 400);
});

test('DynamoDbStockRepository createBundleAtomic writes bundle and STOCK_ADDED ledger entry', async () => {
  const { doc, sent } = createMockDocClient(async (cmd) => {
    if (cmd.constructor.name === 'GetCommand') {
      return { Item: { PK: 'CP#cp-north-hub', SK: 'META' } };
    }
    return {};
  });
  const repo = new DynamoDbStockRepository('BlanketRunTable', undefined, doc);
  const bundle = await repo.createBundleAtomic({
    cpId: 'cp-north-hub',
    category: 'thermals',
    size: 'Adult L',
    label: 'Thermal Box #1',
    qty: 12,
    actorId: 'coord-ops',
  });
  assert.equal(bundle.availableQty, 12);
  assert.ok(sent.some((c) => c.name === 'TransactWriteCommand'));
});
