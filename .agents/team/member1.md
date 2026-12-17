# Member 1 — Backend, Shared Contracts & Concurrency Lead (`member1`)

> **Session Start Rule**: Tell the AI agent *"I am member1"* so it enforces your exact scope and checks `node scripts/check-conflicts.mjs --role member1`.

## 1. Your Ownership & Boundaries
- **Branch Prefix**: `feat/m1-*`
- **Owned Paths**: `packages/shared/` *(Stage 1 lock)*, `services/api/src/domain/`, `services/api/src/store/`, `services/api/src/handlers/`, `services/api/src/router.ts`, `services/api/tests/`
- **NEVER Touch**: `apps/web/`, `infra/`, `amplify.yml`, `README.md` (log a request in [TEAM_HANDOFF.md](../../TEAM_HANDOFF.md) if you need anything changed there).

---

## 2. Step-by-Step Playbook (What to Do & When)

### Stage 0 — Setup (Hour 0–1 · Repo Owner)
1. Complete **WeMakeDevs + AWS Builder Center + SheerID** student verification.
2. Since you own `ManojSingh3003/BlanketRun` (GitHub does not allow forking your own personal repo), work directly via **feature branches + Pull Requests** (never push feature work directly to `main`):
   ```powershell
   cd c:\My_Files\PROJECTS\BlanketRun
   git config core.hooksPath .githooks
   git checkout -b feat/m1-shared-contracts
   ```
3. *(Recommended)* In GitHub **Settings → Branches**, protect `main` (require PR + passing CI check) and review/merge both your PRs and teammates' Cross-Fork PRs into `main`.

### Stage 1 — Lock Shared Contracts & Workspaces FIRST (Hour 1–3 · Everyone Depends on This)
On branch `feat/m1-shared-contracts`, initialize root `package.json` workspaces (`packages/*`, `services/*`, `apps/*`) + `tsconfig.base.json` and define `packages/shared/`:
1. **Types (`types.ts`)** using exact glossary from [TEAM_PLAN.md](../../TEAM_PLAN.md):
   - `CollectionPoint`, `StockBundle` (`availableQty`, `reservedQty`, `version`)
   - `ShelterRequest` (`needQty`, `allocatedQty`, `deliveredQty`, `needStatus`, `needVersion`, `urgency`)
   - `Claim` (`status`: `CLAIMED | PICKED_UP | IN_TRANSIT | DELIVERED | REALLOCATED | RELEASED`, `surplusQty`, `rerouteRequired`, `expiresAt`, `version`)
   - `LedgerEvent`, `RerouteSuggestion`, `SnapshotResponse`, `RaceSimulationResult`
2. **Zod Schemas (`schemas.ts`)** for boundary validation (OWASP A03):
   - `CreateClaimInputSchema` (requires `expectedBundleVersion` + `idempotencyKey`)
   - `UpdateClaimStatusInputSchema`, `UpdateShelterNeedInputSchema`, `ReallocateClaimInputSchema`, `RaceSimulationInputSchema`
3. **Pure Geo/Matching Helper (`geo.ts`)**:
   - `haversineDistanceKm(a, b)` (0 paid APIs) + `computeRerouteSuggestions(claims, requests)`
4. Run `node scripts/check-conflicts.mjs --role member1`, commit, push, merge to `main`, and announce **"Stage 1 Contracts Locked"** to Members 2, 3, 4.

### Stage 2 — Build API Domain, \$0 Local Store & DynamoDB Store (Hour 3–18)
On `feat/m1-api-core`:
1. **Domain Errors & DIP Port**:
   - `ConflictError` (`409 CONFLICT_STALE_VERSION`), `NotFoundError` (`404`), `ValidationError` (`400`)
   - `StockRepository` interface (`getSnapshot`, `createClaimAtomic`, `advanceClaimStatus`, `updateShelterNeedAtomic`, `reallocateClaimAtomic`, `resetDemoState`)
2. **Business Logic (`BlanketRunService`)**:
   - Claim state machine transitions (`CLAIMED -> PICKED_UP -> IN_TRANSIT -> DELIVERED | RELEASED`)
   - `simulateRace()` firing concurrent `Promise.all` claims against the same bundle `version`
3. **Two Implementations of `StockRepository`**:
   - `InMemoryTransactionalRepository` (for \$0 local dev + fast unit tests)
   - `DynamoDbStockRepository` (using `@aws-sdk/client-dynamodb` + `@aws-sdk/lib-dynamodb` `TransactWriteCommand` with `ConditionExpression: availableQty >= :q AND #v = :expectedV` and `attribute_not_exists(PK)` idempotency guard)
4. **Endpoints (`router.ts` + `handlers/lambda.ts` + `devServer.ts`)**:
   - `GET /healthz`, `GET /api/snapshot`, `POST /api/claims`, `PATCH /api/claims/:id/status`, `POST /api/claims/:id/reallocate`, `PATCH /api/shelters/requests/:id`, `POST /api/demo/race`, `POST /api/demo/reset`
5. **Mandatory Tests (`services/api/tests/concurrency.test.ts`)**:
   - **Test 1**: 10-way concurrent claim race → exactly 1 wins (`201`), 9 reject (`409 Conflict`), stock never negative.
   - **Test 2**: Duplicate `idempotencyKey` replays safely without deducting stock twice.
   - **Test 3**: Shelter cuts need while claim is `IN_TRANSIT` → `rerouteRequired: true` + `surplusQty` computed → atomic reallocation updates both shelters cleanly.

### Stage 3 — Live AWS DynamoDB Verification (Hour 18–36)
1. Wait for Member 4 to deploy `BlanketRunTable` & Lambda Function URL.
2. Verify `BLANKETRUN_TABLE` env var works end-to-end against real DynamoDB (`TransactWriteCommand` + `expiresAt` TTL).
3. If Member 2 or 3 needs a new API field, fulfill it only after they log it in `TEAM_HANDOFF.md` (or update `packages/shared` and notify everyone).

### Stage 4 & 5 — Security/Bloat Audit & Demo Support (Hour 36–72)
- Run OWASP boundary check + `ponytail-review` on `services/api/`.
- Keep `node scripts/check-conflicts.mjs --role member1` green and push final commits well before deadline.
