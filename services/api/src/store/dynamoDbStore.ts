import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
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

function isTransactionCanceled(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name: string }).name === 'TransactionCanceledException'
  );
}

/**
 * Production Amazon DynamoDB repository using Single-Table TransactWriteCommand
 * with ConditionExpression optimistic locking and idempotency keys.
 */
export class DynamoDbStockRepository implements StockRepository {
  private readonly doc: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(
    tableName: string,
    client = new DynamoDBClient({}),
    docClient?: DynamoDBDocumentClient,
  ) {
    this.tableName = tableName;
    this.doc =
      docClient ??
      DynamoDBDocumentClient.from(client, {
        marshallOptions: { removeUndefinedValues: true },
      });
  }

  async getSnapshot() {
    // ponytail: bounded Scan fits hackathon dataset (<1k items) in Always Free 25 RCU;
    // ceiling: >5k items -> replace with GSI1 Query per entityType.
    const items: Record<string, unknown>[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined = undefined;
    do {
      const res = await this.doc.send(
        new ScanCommand({
          TableName: this.tableName,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      items.push(...((res.Items ?? []) as Record<string, unknown>[]));
      exclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (exclusiveStartKey);

    const collectionPoints: CollectionPoint[] = [];
    const bundles: StockBundle[] = [];
    const shelterRequests: ShelterRequest[] = [];
    const claims: Claim[] = [];
    const ledger: LedgerEvent[] = [];

    for (const item of items) {
      switch (item.entityType) {
        case 'COLLECTION_POINT':
          collectionPoints.push(item.data as CollectionPoint);
          break;
        case 'BUNDLE':
          bundles.push(item.data as StockBundle);
          break;
        case 'SHELTER_REQUEST':
          shelterRequests.push(item.data as ShelterRequest);
          break;
        case 'CLAIM':
          claims.push(item.data as Claim);
          break;
        case 'LEDGER':
          ledger.push(item.data as LedgerEvent);
          break;
      }
    }

    collectionPoints.sort((a, b) => a.cpId.localeCompare(b.cpId));
    bundles.sort((a, b) => a.bundleId.localeCompare(b.bundleId));
    shelterRequests.sort((a, b) => a.requestId.localeCompare(b.requestId));
    claims.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    ledger.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { collectionPoints, bundles, shelterRequests, claims, ledger: ledger.slice(0, 100) };
  }

  async createClaimAtomic(input: CreateClaimInput): Promise<ClaimMutationResult> {
    const idempRes = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `IDEMP#${input.idempotencyKey}`, SK: 'CLAIM' },
      }),
    );
    if (idempRes.Item?.claimId) {
      const claimRes = await this.doc.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: `CLAIM#${String(idempRes.Item.claimId)}`, SK: 'META' },
        }),
      );
      if (claimRes.Item?.data) {
        return { claim: claimRes.Item.data as Claim, replayed: true };
      }
    }

    const [bundleRes, reqRes] = await Promise.all([
      this.doc.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: `CP#${input.cpId}`, SK: `BUNDLE#${input.bundleId}` },
        }),
      ),
      this.doc.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: `REQ#${input.requestId}`, SK: 'META' },
        }),
      ),
    ]);

    const bundle = bundleRes.Item?.data as StockBundle | undefined;
    if (!bundle) throw new NotFoundError(`StockBundle ${input.bundleId} not found at ${input.cpId}`);

    const req = reqRes.Item?.data as ShelterRequest | undefined;
    if (!req) throw new NotFoundError(`ShelterRequest ${input.requestId} not found`);

    if (req.category !== bundle.category) {
      throw new ValidationError(
        `Category mismatch: bundle is ${bundle.category}, request needs ${req.category}`,
      );
    }
    if (req.needStatus === 'CANCELLED' || req.needStatus === 'FULFILLED') {
      throw new ConflictError(`ShelterRequest ${req.requestId} is already ${req.needStatus}`);
    }

    const nowIso = new Date().toISOString();
    const claimId = `clm-${randomUUID().slice(0, 8)}`;
    const txId = `tx-${randomUUID().slice(0, 8)}`;
    const expiresAt = Math.floor(Date.now() / 1000) + CLAIM_LEASE_SECONDS;

    const claim: Claim = {
      claimId,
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
      expiresAt,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextNeedStatus = deriveNeedStatus(req.needQty, req.allocatedQty + input.qty, req.deliveredQty, false);

    const ledgerEvent: LedgerEvent = {
      eventId: `evt-${randomUUID().slice(0, 8)}`,
      txId,
      action: 'CLAIM_CREATED',
      actorId: input.volunteerId,
      entityId: claimId,
      delta: -input.qty,
      outcome: 'COMMITTED',
      detail: `${input.volunteerName} claimed ${input.qty} ${bundle.category} for ${req.shelterName}`,
      timestamp: nowIso,
    };

    try {
      await this.doc.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `CP#${input.cpId}`, SK: `BUNDLE#${input.bundleId}` },
                UpdateExpression:
                  'SET #d.availableQty = #d.availableQty - :q, #d.reservedQty = #d.reservedQty + :q, #d.#v = #d.#v + :one',
                ConditionExpression: '#d.availableQty >= :q AND #d.#v = :expectedV',
                ExpressionAttributeNames: { '#d': 'data', '#v': 'version' },
                ExpressionAttributeValues: {
                  ':q': input.qty,
                  ':expectedV': input.expectedBundleVersion,
                  ':one': 1,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: { PK: `IDEMP#${input.idempotencyKey}`, SK: 'CLAIM', claimId, expiresAt },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: { PK: `CLAIM#${claimId}`, SK: 'META', entityType: 'CLAIM', expiresAt, data: claim },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `REQ#${input.requestId}`, SK: 'META' },
                UpdateExpression:
                  'SET #d.allocatedQty = #d.allocatedQty + :q, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one',
                ConditionExpression: '#d.needStatus <> :cancelled AND #d.needStatus <> :fulfilled',
                ExpressionAttributeNames: { '#d': 'data' },
                ExpressionAttributeValues: {
                  ':q': input.qty,
                  ':st': nextNeedStatus,
                  ':one': 1,
                  ':cancelled': 'CANCELLED',
                  ':fulfilled': 'FULFILLED',
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  PK: `LEDGER#${nowIso.slice(0, 10)}`,
                  SK: `${nowIso}#${txId}`,
                  entityType: 'LEDGER',
                  data: ledgerEvent,
                },
              },
            },
          ],
        }),
      );
    } catch (err) {
      if (isTransactionCanceled(err)) {
        const conflictTs = new Date().toISOString();
        const conflictTxId = `tx-${randomUUID().slice(0, 8)}`;
        const [, freshRes] = await Promise.allSettled([
          this.doc.send(
            new PutCommand({
              TableName: this.tableName,
              Item: {
                PK: `LEDGER#${conflictTs.slice(0, 10)}`,
                SK: `${conflictTs}#${conflictTxId}`,
                entityType: 'LEDGER',
                data: {
                  eventId: `evt-${randomUUID().slice(0, 8)}`,
                  txId: conflictTxId,
                  action: 'CLAIM_CONFLICT',
                  actorId: input.volunteerId,
                  entityId: input.bundleId,
                  delta: 0,
                  outcome: 'CONFLICT_REJECTED',
                  detail: `Atomic transaction rejected for bundle ${input.bundleId} (expected v${input.expectedBundleVersion})`,
                  timestamp: conflictTs,
                } satisfies LedgerEvent,
              },
            }),
          ),
          this.doc.send(
            new GetCommand({
              TableName: this.tableName,
              Key: { PK: `CP#${input.cpId}`, SK: `BUNDLE#${input.bundleId}` },
            }),
          ),
        ]);
        const freshBundle =
          freshRes.status === 'fulfilled'
            ? (freshRes.value?.Item?.data as StockBundle | undefined)
            : undefined;
        throw new ConflictError(
          freshBundle
            ? `Bundle updated by another volunteer (expected v${input.expectedBundleVersion}, live v${freshBundle.version}). Refresh and retry.`
            : `Atomic transaction rejected for bundle ${input.bundleId} (stale version or insufficient stock).`,
          {
            liveAvailableQty: freshBundle?.availableQty ?? bundle.availableQty,
            liveVersion: freshBundle?.version ?? bundle.version,
          },
        );
      }
      throw err;
    }

    return { claim, replayed: false };
  }

  async advanceClaimStatus(
    claimId: string,
    nextStatus: Extract<ClaimStatus, 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RELEASED'>,
    actorId: string,
  ): Promise<Claim> {
    const claimRes = await this.doc.send(
      new GetCommand({ TableName: this.tableName, Key: { PK: `CLAIM#${claimId}`, SK: 'META' } }),
    );
    const claim = claimRes.Item?.data as Claim | undefined;
    if (!claim) throw new NotFoundError(`Claim ${claimId} not found`);

    const updated: Claim = {
      ...claim,
      status: nextStatus,
      ...(nextStatus === 'DELIVERED' || nextStatus === 'RELEASED'
        ? { surplusQty: 0, rerouteRequired: false }
        : {}),
      version: claim.version + 1,
      updatedAt: new Date().toISOString(),
    };

    const transactItems: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']> = [
      {
        Put: {
          TableName: this.tableName,
          Item: { PK: `CLAIM#${claimId}`, SK: 'META', entityType: 'CLAIM', data: updated },
        },
      },
      {
        Put: {
          TableName: this.tableName,
          Item: {
            PK: `LEDGER#${updated.updatedAt.slice(0, 10)}`,
            SK: `${updated.updatedAt}#${randomUUID().slice(0, 8)}`,
            entityType: 'LEDGER',
            data: {
              eventId: `evt-${randomUUID().slice(0, 8)}`,
              txId: `tx-${randomUUID().slice(0, 8)}`,
              action: 'CLAIM_STATUS_CHANGED',
              actorId,
              entityId: claimId,
              delta: nextStatus === 'RELEASED' ? claim.qty : 0,
              outcome: 'COMMITTED',
              detail: `Claim ${claimId} moved to ${nextStatus}`,
              timestamp: updated.updatedAt,
            } satisfies LedgerEvent,
          },
        },
      },
    ];

    if (nextStatus === 'DELIVERED' || nextStatus === 'RELEASED') {
      const reqRes = await this.doc.send(
        new GetCommand({ TableName: this.tableName, Key: { PK: `REQ#${claim.requestId}`, SK: 'META' } }),
      );
      const req = reqRes.Item?.data as ShelterRequest | undefined;
      if (!req) throw new NotFoundError(`Linked ShelterRequest ${claim.requestId} not found`);

      if (nextStatus === 'DELIVERED') {
        const deliverable = Math.max(0, claim.qty - claim.surplusQty);
        const returnedSurplus = claim.qty - deliverable;
        const nextAllocated = Math.max(0, req.allocatedQty - returnedSurplus);
        const nextNeedStatus = deriveNeedStatus(
          req.needQty,
          nextAllocated,
          req.deliveredQty + deliverable,
          req.needStatus === 'CANCELLED',
        );
        transactItems.push(
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `CP#${claim.cpId}`, SK: `BUNDLE#${claim.bundleId}` },
              UpdateExpression:
                returnedSurplus > 0
                  ? 'SET #d.reservedQty = #d.reservedQty - :q, #d.availableQty = #d.availableQty + :ret, #d.#v = #d.#v + :one'
                  : 'SET #d.reservedQty = #d.reservedQty - :q',
              ConditionExpression: '#d.reservedQty >= :q',
              ExpressionAttributeNames: returnedSurplus > 0 ? { '#d': 'data', '#v': 'version' } : { '#d': 'data' },
              ExpressionAttributeValues:
                returnedSurplus > 0 ? { ':q': claim.qty, ':ret': returnedSurplus, ':one': 1 } : { ':q': claim.qty },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `REQ#${claim.requestId}`, SK: 'META' },
              UpdateExpression:
                returnedSurplus > 0
                  ? 'SET #d.deliveredQty = #d.deliveredQty + :deliv, #d.allocatedQty = #d.allocatedQty - :ret, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one'
                  : 'SET #d.deliveredQty = #d.deliveredQty + :deliv, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one',
              ExpressionAttributeNames: { '#d': 'data' },
              ExpressionAttributeValues:
                returnedSurplus > 0
                  ? { ':deliv': deliverable, ':ret': returnedSurplus, ':st': nextNeedStatus, ':one': 1 }
                  : { ':deliv': deliverable, ':st': nextNeedStatus, ':one': 1 },
            },
          },
        );
      } else {
        const nextAllocated = Math.max(0, req.allocatedQty - claim.qty);
        const nextNeedStatus = deriveNeedStatus(
          req.needQty,
          nextAllocated,
          req.deliveredQty,
          req.needStatus === 'CANCELLED',
        );
        transactItems.push(
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `CP#${claim.cpId}`, SK: `BUNDLE#${claim.bundleId}` },
              UpdateExpression:
                'SET #d.reservedQty = #d.reservedQty - :q, #d.availableQty = #d.availableQty + :q, #d.#v = #d.#v + :one',
              ConditionExpression: '#d.reservedQty >= :q',
              ExpressionAttributeNames: { '#d': 'data', '#v': 'version' },
              ExpressionAttributeValues: { ':q': claim.qty, ':one': 1 },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `REQ#${claim.requestId}`, SK: 'META' },
              UpdateExpression:
                'SET #d.allocatedQty = #d.allocatedQty - :q, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one',
              ConditionExpression: '#d.allocatedQty >= :q',
              ExpressionAttributeNames: { '#d': 'data' },
              ExpressionAttributeValues: { ':q': claim.qty, ':st': nextNeedStatus, ':one': 1 },
            },
          },
        );
      }
    }

    await this.doc.send(new TransactWriteCommand({ TransactItems: transactItems }));
    return updated;
  }

  async updateShelterNeedAtomic(
    requestId: string,
    newNeedQty: number,
    cancel: boolean,
    actorId: string,
  ): Promise<ShelterUpdateResult> {
    const snap = await this.getSnapshot();
    const req = snap.shelterRequests.find((r) => r.requestId === requestId);
    if (!req) throw new NotFoundError(`ShelterRequest ${requestId} not found`);

    const targetQty = cancel ? 0 : newNeedQty;
    const updatedReq: ShelterRequest = {
      ...req,
      needQty: targetQty,
      needStatus: deriveNeedStatus(targetQty, req.allocatedQty, req.deliveredQty, cancel),
      needVersion: req.needVersion + 1,
    };

    let excess = Math.max(0, updatedReq.allocatedQty - targetQty);
    const impactedClaims: Claim[] = [];
    const transactItems: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']> = [
      {
        Put: {
          TableName: this.tableName,
          Item: { PK: `REQ#${requestId}`, SK: 'META', entityType: 'SHELTER_REQUEST', data: updatedReq },
        },
      },
    ];

    for (const claim of snap.claims) {
      if (
        claim.requestId !== requestId ||
        !['CLAIMED', 'PICKED_UP', 'IN_TRANSIT'].includes(claim.status) ||
        excess <= 0
      ) {
        continue;
      }
      const surplus = Math.min(claim.qty, excess);
      excess -= surplus;
      const flagged: Claim = {
        ...claim,
        surplusQty: surplus,
        rerouteRequired: surplus > 0,
        updatedAt: new Date().toISOString(),
      };
      impactedClaims.push(flagged);
      transactItems.push({
        Put: {
          TableName: this.tableName,
          Item: { PK: `CLAIM#${flagged.claimId}`, SK: 'META', entityType: 'CLAIM', data: flagged },
        },
      });
    }

    const nowIso = new Date().toISOString();
    transactItems.push({
      Put: {
        TableName: this.tableName,
        Item: {
          PK: `LEDGER#${nowIso.slice(0, 10)}`,
          SK: `${nowIso}#${randomUUID().slice(0, 8)}`,
          entityType: 'LEDGER',
          data: {
            eventId: `evt-${randomUUID().slice(0, 8)}`,
            txId: `tx-${randomUUID().slice(0, 8)}`,
            action: 'SHELTER_NEED_UPDATED',
            actorId,
            entityId: requestId,
            delta: targetQty,
            outcome: 'COMMITTED',
            detail: `${req.shelterName} updated need to ${targetQty}`,
            timestamp: nowIso,
          } satisfies LedgerEvent,
        },
      },
    });

    await this.doc.send(new TransactWriteCommand({ TransactItems: transactItems }));
    return { request: updatedReq, impactedClaims };
  }

  async reallocateClaimAtomic(
    claimId: string,
    targetRequestId: string,
    actorId: string,
  ): Promise<ReallocateResult> {
    const snap = await this.getSnapshot();
    const claim = snap.claims.find((c) => c.claimId === claimId);
    const newReq = snap.shelterRequests.find((r) => r.requestId === targetRequestId);
    const oldReq = claim ? snap.shelterRequests.find((r) => r.requestId === claim.requestId) : undefined;
    if (!claim || !oldReq || !newReq) throw new NotFoundError('Claim or shelter request not found');
    if (!claim.rerouteRequired || claim.surplusQty <= 0) {
      throw new ValidationError('Claim does not require reallocation');
    }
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
    const nowIso = new Date().toISOString();
    const updatedOldClaim: Claim = {
      ...claim,
      qty: keptForOld === 0 ? claim.qty : keptForOld,
      status: keptForOld === 0 ? 'REALLOCATED' : claim.status,
      surplusQty: 0,
      rerouteRequired: false,
      version: claim.version + 1,
      updatedAt: nowIso,
    };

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
      status: updatedOldClaim.status === 'REALLOCATED' ? 'IN_TRANSIT' : updatedOldClaim.status,
      surplusQty: 0,
      rerouteRequired: false,
      expiresAt: claim.expiresAt,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const oldNextStatus = deriveNeedStatus(
      oldReq.needQty,
      Math.max(0, oldReq.allocatedQty - transferQty),
      oldReq.deliveredQty,
      oldReq.needStatus === 'CANCELLED',
    );
    const newNextStatus = deriveNeedStatus(
      newReq.needQty,
      newReq.allocatedQty + transferQty,
      newReq.deliveredQty,
      false,
    );

    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: { PK: `CLAIM#${updatedOldClaim.claimId}`, SK: 'META', entityType: 'CLAIM', data: updatedOldClaim },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: { PK: `CLAIM#${newClaim.claimId}`, SK: 'META', entityType: 'CLAIM', data: newClaim },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `REQ#${oldReq.requestId}`, SK: 'META' },
              UpdateExpression:
                'SET #d.allocatedQty = #d.allocatedQty - :q, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one',
              ExpressionAttributeNames: { '#d': 'data' },
              ExpressionAttributeValues: { ':q': transferQty, ':st': oldNextStatus, ':one': 1 },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `REQ#${newReq.requestId}`, SK: 'META' },
              UpdateExpression:
                'SET #d.allocatedQty = #d.allocatedQty + :q, #d.needStatus = :st, #d.needVersion = #d.needVersion + :one',
              ExpressionAttributeNames: { '#d': 'data' },
              ExpressionAttributeValues: { ':q': transferQty, ':st': newNextStatus, ':one': 1 },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: `LEDGER#${nowIso.slice(0, 10)}`,
                SK: `${nowIso}#${randomUUID().slice(0, 8)}`,
                entityType: 'LEDGER',
                data: {
                  eventId: `evt-${randomUUID().slice(0, 8)}`,
                  txId: `tx-${randomUUID().slice(0, 8)}`,
                  action: 'CLAIM_REALLOCATED',
                  actorId,
                  entityId: newClaim.claimId,
                  delta: transferQty,
                  outcome: 'COMMITTED',
                  detail: `Rerouted ${transferQty} ${claim.category} from ${oldReq.shelterName} to ${newReq.shelterName}`,
                  timestamp: nowIso,
                } satisfies LedgerEvent,
              },
            },
          },
        ],
      }),
    );

    return { releasedClaim: updatedOldClaim, newClaim };
  }

  async createBundleAtomic(input: CreateBundleInput): Promise<StockBundle> {
    const cpRes = await this.doc.send(
      new GetCommand({ TableName: this.tableName, Key: { PK: `CP#${input.cpId}`, SK: 'META' } }),
    );
    if (!cpRes.Item) {
      throw new NotFoundError(`CollectionPoint ${input.cpId} not found`);
    }

    const nowIso = new Date().toISOString();
    const txId = `tx-${randomUUID().slice(0, 8)}`;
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

    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: `CP#${bundle.cpId}`,
                SK: `BUNDLE#${bundle.bundleId}`,
                entityType: 'BUNDLE',
                data: bundle,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: `LEDGER#${nowIso.slice(0, 10)}`,
                SK: `${nowIso}#${txId}`,
                entityType: 'LEDGER',
                data: {
                  eventId: `evt-${randomUUID().slice(0, 8)}`,
                  txId,
                  action: 'STOCK_ADDED',
                  actorId: input.actorId,
                  entityId: bundle.bundleId,
                  delta: input.qty,
                  outcome: 'COMMITTED',
                  detail: `Logged ${input.qty} ${input.category} (${input.label}) at ${input.cpId}`,
                  timestamp: nowIso,
                } satisfies LedgerEvent,
              },
            },
          },
        ],
      }),
    );

    return bundle;
  }

  async createShelterRequestAtomic(input: CreateShelterRequestInput): Promise<ShelterRequest> {
    const nowIso = new Date().toISOString();
    const txId = `tx-${randomUUID().slice(0, 8)}`;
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

    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: `REQ#${req.requestId}`,
                SK: 'META',
                entityType: 'SHELTER_REQUEST',
                data: req,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: `LEDGER#${nowIso.slice(0, 10)}`,
                SK: `${nowIso}#${txId}`,
                entityType: 'LEDGER',
                data: {
                  eventId: `evt-${randomUUID().slice(0, 8)}`,
                  txId,
                  action: 'SHELTER_REQUEST_CREATED',
                  actorId: input.actorId,
                  entityId: req.requestId,
                  delta: input.needQty,
                  outcome: 'COMMITTED',
                  detail: `${req.shelterName} requested ${req.needQty} ${req.category} (${req.urgency})`,
                  timestamp: nowIso,
                } satisfies LedgerEvent,
              },
            },
          },
        ],
      }),
    );

    return req;
  }

  async resetDemoState(): Promise<void> {
    const existing = await this.doc.send(
      new ScanCommand({ TableName: this.tableName, ProjectionExpression: 'PK, SK' }),
    );
    const keys = existing.Items ?? [];
    for (let i = 0; i < keys.length; i += 25) {
      const batch = keys.slice(i, i + 25).map((k) => ({ DeleteRequest: { Key: { PK: k.PK, SK: k.SK } } }));
      if (batch.length > 0) {
        await this.doc.send(new BatchWriteCommand({ RequestItems: { [this.tableName]: batch } }));
      }
    }

    const seed = createInitialSeed();
    const puts = [
      ...seed.collectionPoints.map((cp) => ({
        PutRequest: { Item: { PK: `CP#${cp.cpId}`, SK: 'META', entityType: 'COLLECTION_POINT', data: cp } },
      })),
      ...seed.bundles.map((b) => ({
        PutRequest: { Item: { PK: `CP#${b.cpId}`, SK: `BUNDLE#${b.bundleId}`, entityType: 'BUNDLE', data: b } },
      })),
      ...seed.shelterRequests.map((r) => ({
        PutRequest: { Item: { PK: `REQ#${r.requestId}`, SK: 'META', entityType: 'SHELTER_REQUEST', data: r } },
      })),
      ...seed.ledger.map((l) => ({
        PutRequest: {
          Item: { PK: `LEDGER#${l.timestamp.slice(0, 10)}`, SK: `${l.timestamp}#${l.txId}`, entityType: 'LEDGER', data: l },
        },
      })),
    ];
    for (let i = 0; i < puts.length; i += 25) {
      await this.doc.send(new BatchWriteCommand({ RequestItems: { [this.tableName]: puts.slice(i, i + 25) } }));
    }
  }
}
