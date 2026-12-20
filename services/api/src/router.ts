import {
  CreateBundleInputSchema,
  CreateClaimInputSchema,
  CreateShelterRequestInputSchema,
  RaceSimulationInputSchema,
  ReallocateClaimInputSchema,
  UpdateClaimStatusInputSchema,
  UpdateShelterNeedInputSchema,
} from '@blanketrun/shared';
import { BlanketRunService } from './domain/blanketRunService.js';
import { DomainError, ValidationError } from './domain/errors.js';
import { DynamoDbStockRepository } from './store/dynamoDbStore.js';
import { InMemoryTransactionalRepository } from './store/inMemoryStore.js';

export interface HttpRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function jsonResponse(statusCode: number, payload: unknown): HttpResponse {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': process.env.ALLOWED_ORIGIN ?? '*',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
      'access-control-allow-headers': 'content-type,x-actor-role',
    },
    body: JSON.stringify(payload),
  };
}

function parseSchema<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { flatten: () => unknown } } },
  raw: unknown,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError('Invalid request payload', parsed.error.flatten());
  }
  return parsed.data;
}

export function createServiceFromEnv(): BlanketRunService {
  const tableName = process.env.BLANKETRUN_TABLE;
  const repo = tableName
    ? new DynamoDbStockRepository(tableName)
    : new InMemoryTransactionalRepository();
  return new BlanketRunService(repo);
}

export async function routeRequest(
  service: BlanketRunService,
  req: HttpRequest,
): Promise<HttpResponse> {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') {
    return jsonResponse(204, {});
  }

  try {
    if (method === 'GET' && req.path === '/healthz') {
      return jsonResponse(200, {
        ok: true,
        service: 'blanketrun-api',
        storage: process.env.BLANKETRUN_TABLE ? 'dynamodb' : 'memory',
      });
    }

    if (method === 'GET' && req.path === '/api/snapshot') {
      return jsonResponse(200, await service.getSnapshot());
    }

    if (method === 'POST' && req.path === '/api/claims') {
      const input = parseSchema(CreateClaimInputSchema, req.body);
      const result = await service.claimBundle(input);
      return jsonResponse(result.replayed ? 200 : 201, result);
    }

    if (method === 'POST' && req.path === '/api/bundles') {
      const input = parseSchema(CreateBundleInputSchema, req.body);
      return jsonResponse(201, await service.createBundle(input));
    }

    if (method === 'POST' && req.path === '/api/shelters/requests') {
      const input = parseSchema(CreateShelterRequestInputSchema, req.body);
      return jsonResponse(201, await service.createShelterRequest(input));
    }

    const statusMatch = /^\/api\/claims\/([^/]+)\/status$/.exec(req.path);
    if (method === 'PATCH' && statusMatch?.[1]) {
      const input = parseSchema(UpdateClaimStatusInputSchema, req.body);
      return jsonResponse(200, await service.advanceClaimStatus(statusMatch[1], input.nextStatus, input.actorId));
    }

    const reallocateMatch = /^\/api\/claims\/([^/]+)\/reallocate$/.exec(req.path);
    if (method === 'POST' && reallocateMatch?.[1]) {
      const input = parseSchema(ReallocateClaimInputSchema, req.body);
      return jsonResponse(200, await service.reallocateClaim(reallocateMatch[1], input.targetRequestId, input.actorId));
    }

    const shelterMatch = /^\/api\/shelters\/requests\/([^/]+)$/.exec(req.path);
    if (method === 'PATCH' && shelterMatch?.[1]) {
      const input = parseSchema(UpdateShelterNeedInputSchema, req.body);
      return jsonResponse(
        200,
        await service.updateShelterNeed(shelterMatch[1], input.newNeedQty, Boolean(input.cancel), input.actorId),
      );
    }

    if (method === 'POST' && req.path === '/api/demo/race') {
      const input = parseSchema(RaceSimulationInputSchema, req.body);
      return jsonResponse(200, await service.simulateRace(input));
    }

    if (method === 'POST' && req.path === '/api/demo/reset') {
      await service.resetDemoState();
      return jsonResponse(200, await service.getSnapshot());
    }

    return jsonResponse(404, { code: 'NOT_FOUND', message: `Route not found: ${method} ${req.path}` });
  } catch (err) {
    if (err instanceof DomainError) {
      return jsonResponse(err.statusCode, {
        code: err.code,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[BlanketRun API] Unhandled error', err);
    return jsonResponse(500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
  }
}
