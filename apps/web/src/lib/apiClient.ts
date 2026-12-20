import type {
  ConflictErrorPayload,
  CreateBundleInput,
  CreateClaimInput,
  CreateShelterRequestInput,
  RaceSimulationInput,
  RaceSimulationResult,
  ReallocateClaimInput,
  ShelterRequest,
  SnapshotResponse,
  StockBundle,
  UpdateClaimStatusInput,
  UpdateShelterNeedInput,
  UserRole,
} from '@blanketrun/shared';

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ApiConflictError extends ApiError {
  readonly liveAvailableQty?: number;
  readonly liveVersion?: number;

  constructor(payload: ConflictErrorPayload) {
    super(409, payload.code, payload.message, payload.details);
    this.name = 'ApiConflictError';
    if (payload.details?.liveAvailableQty !== undefined) {
      this.liveAvailableQty = payload.details.liveAvailableQty;
    }
    if (payload.details?.liveVersion !== undefined) {
      this.liveVersion = payload.details.liveVersion;
    }
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    role?: UserRole;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.role) {
    headers['x-actor-role'] = options.role;
  }

  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, init);

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj = (parsed ?? {}) as {
      code?: string;
      message?: string;
      details?: unknown;
    };

    if (res.status === 409 && errObj.code === 'CONFLICT_STALE_VERSION') {
      const conflictDetails =
        errObj.details && typeof errObj.details === 'object'
          ? (errObj.details as ConflictErrorPayload['details'])
          : undefined;
      throw new ApiConflictError({
        code: 'CONFLICT_STALE_VERSION',
        message: errObj.message ?? 'Stale version conflict. Live stock updated.',
        ...(conflictDetails !== undefined ? { details: conflictDetails } : {}),
      });
    }

    throw new ApiError(
      res.status,
      errObj.code ?? 'HTTP_ERROR',
      errObj.message ?? `Request failed (${res.status})`,
      errObj.details,
    );
  }

  return parsed as T;
}

export interface CreateClaimResponse {
  replayed?: boolean;
  [key: string]: unknown;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  storage?: 'dynamodb' | 'memory';
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/healthz');
}

export function fetchSnapshot(): Promise<SnapshotResponse> {
  return requestJson<SnapshotResponse>('/api/snapshot');
}

export function createClaim(
  input: CreateClaimInput,
  role: UserRole = 'VOLUNTEER',
): Promise<CreateClaimResponse> {
  return requestJson<CreateClaimResponse>('/api/claims', {
    method: 'POST',
    body: input,
    role,
  });
}

export function advanceClaimStatus(
  claimId: string,
  input: UpdateClaimStatusInput,
  role: UserRole = 'VOLUNTEER',
): Promise<unknown> {
  return requestJson(`/api/claims/${encodeURIComponent(claimId)}/status`, {
    method: 'PATCH',
    body: input,
    role,
  });
}

export function reallocateClaim(
  claimId: string,
  input: ReallocateClaimInput,
  role: UserRole = 'VOLUNTEER',
): Promise<unknown> {
  return requestJson(`/api/claims/${encodeURIComponent(claimId)}/reallocate`, {
    method: 'POST',
    body: input,
    role,
  });
}

export function updateShelterNeed(
  requestId: string,
  input: UpdateShelterNeedInput,
  role: UserRole = 'SHELTER',
): Promise<unknown> {
  return requestJson(`/api/shelters/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: input,
    role,
  });
}

export function runRaceSimulation(
  input: RaceSimulationInput,
  role: UserRole = 'COORDINATOR',
): Promise<RaceSimulationResult> {
  return requestJson<RaceSimulationResult>('/api/demo/race', {
    method: 'POST',
    body: input,
    role,
  });
}

export function resetDemoState(
  role: UserRole = 'COORDINATOR',
): Promise<SnapshotResponse> {
  return requestJson<SnapshotResponse>('/api/demo/reset', {
    method: 'POST',
    role,
  });
}

export function createBundle(
  input: CreateBundleInput,
  role: UserRole = 'COORDINATOR',
): Promise<StockBundle> {
  return requestJson<StockBundle>('/api/bundles', {
    method: 'POST',
    body: input,
    role,
  });
}

export function createShelterRequest(
  input: CreateShelterRequestInput,
  role: UserRole = 'SHELTER',
): Promise<ShelterRequest> {
  return requestJson<ShelterRequest>('/api/shelters/requests', {
    method: 'POST',
    body: input,
    role,
  });
}

export { API_BASE_URL };