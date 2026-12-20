# BlanketRun — Atomic Winter Relief Coordination (`Amplify` + `Lambda` + `DynamoDB`)

> **Winter Hacks (WeMakeDevs × AWS · Dec 17–20, 2026)**  
> Turn donated winter **blankets, jackets, and thermals** at local `CollectionPoint`s into conflict-free, mid-route-resilient deliveries to nearby `ShelterRequest`s.

---

## 1. The Problem & How BlanketRun Solves Both Hard Parts

Volunteer-led winter donation drives fail when two volunteers claim the same pile at the same moment, or when a shelter updates its capacity after a volunteer is already on the road.

1. **Hard Part 1 — Concurrent Double-Claim Prevention (`201` vs `409 Conflict`)**
   - Every `StockBundle` carries an optimistic concurrency token (`version`) and every claim submission includes a client `idempotencyKey`.
   - `DynamoDbStockRepository.createClaimAtomic` executes a single DynamoDB `TransactWriteCommand` checking `availableQty >= :qty AND #v = :expectedV` alongside `attribute_not_exists(PK)` on `IDEMP#<key>`.
   - If multiple volunteers click **Claim** simultaneously on the same stock, DynamoDB commits **1** request (`201 Created`) and rejects competing writes (`TransactionCanceledException` → **`409 Conflict` / `CONFLICT_STALE_VERSION`**), returning fresh stock state without ever going negative.
   - Claim leases include a DynamoDB TTL (`expiresAt`) so abandoned reservations expire cleanly.

2. **Hard Part 2 — Mid-Route Shelter Need Changes (`SURPLUS_REROUTE_REQUIRED`)**
   - When a shelter cuts `needQty` or sets `needStatus = CANCELLED` while a volunteer `Claim` is `IN_TRANSIT`, excess carried items are immediately flagged `SURPLUS_REROUTE_REQUIRED`.
   - A DynamoDB Stream (`NEW_AND_OLD_IMAGES`, filtered to `MODIFY` on `SHELTER_REQUEST`) triggers `BlanketRunStreamFunction` for immediate audit alerting, while the API ranks nearby `OPEN`/`PARTIAL` shelters matching the same `ItemCategory` via Haversine distance (`packages/shared/src/geo.ts`).
   - One tap on **Reallocate** executes an atomic `TransactWriteCommand` shifting surplus `qty` from the original `ShelterRequest` to the selected target `ShelterRequest` and appending a `CLAIM_REALLOCATED` entry to `LedgerEvent`.

---

## 2. Architecture & Cost-Safe Serverless Design

```mermaid
flowchart LR
    U["Volunteer / Coordinator / Shelter Browser"] -->|HTTPS Static SPA| AMP["AWS Amplify Hosting (apps/web/dist)"]
    AMP -->|VITE_API_URL| FURL["AWS Lambda Function URL (AuthType: NONE)"]
    FURL --> API["BlanketRunApiFunction (Node.js 22 arm64, Outside VPC)"]
    API <-->|TransactWriteCommand / Scan| DDB[("Amazon DynamoDB: BlanketRunTable\nPROVISIONED 5 RCU / 5 WCU · TTL: expiresAt")]
    DDB -->|Stream: MODIFY SHELTER_REQUEST| STR["BlanketRunStreamFunction (Node.js 22 arm64)"]
    API --> CW["CloudWatch Logs (7-day retention)"]
    STR --> CW
```

### AWS Cost Guardrails Built Into Infrastructure ([infra/template.yaml](infra/template.yaml))
- **DynamoDB Provisioned `5 RCU / 5 WCU`** (parameter max capped at `25`, `PointInTimeRecoveryEnabled: false`) — avoids unexpected On-Demand spikes and stays inside DynamoDB Always Free (`25 GB / 25 RCU / 25 WCU`).
- **Lambda Outside VPC + Function URL** — avoids NAT Gateway charges (`~$32/mo`) and API Gateway request fees.
- **Filtered DynamoDB Stream** — triggers `BlanketRunStreamFunction` only on `MODIFY` events for `entityType = SHELTER_REQUEST`.
- **7-Day CloudWatch Log Retention** — explicit `AWS::Logs::LogGroup` with `RetentionInDays: 7`.
- **Zero-Cost Frontend Maps & Polling** — uses Leaflet + OpenStreetMap (`$0`) and visibility-aware polling (`document.visibilityState === 'visible'` in [apps/web/src/App.tsx](apps/web/src/App.tsx)).

---

## 3. Repository Structure & Team Ownership

| Area | Path | Owner |
|---|---|---|
| Shared schemas, types & Haversine | [packages/shared/](packages/shared/package.json) | Member 1 |
| API domain, DynamoDB & in-memory stores | [services/api/](services/api/package.json) | Member 1 |
| Design tokens, Inventory, Shelters & Map | [apps/web/src/](apps/web/src/App.tsx) | Member 2 |
| Claims, RerouteBanner, RaceDemo & Ledger | `apps/web/src/features/{claims,reroute,race-demo,ledger}/` | Member 3 |
| SAM IaC, Seed, Amplify, E2E, Gates & Docs | [infra/](infra/template.yaml), [amplify.yml](amplify.yml), [apps/web/e2e/](apps/web/e2e/run-e2e.mjs), [scripts/](scripts/check-conflicts.mjs) | Member 4 |

Full workflow and conflict checks: [TEAM_PLAN.md](TEAM_PLAN.md) · [TEAM_HANDOFF.md](TEAM_HANDOFF.md) · [references/aws-free-tier-architecture.md](references/aws-free-tier-architecture.md).

---

## 4. Local Development & Automated Testing

### Prerequisites
- **Node.js >= 22.0.0** and **npm**

### Install, Build & Run Locally (`$0` In-Memory Transactional Parity)
```bash
npm ci
npm run build
```

Start the local API server (`http://localhost:4000`, uses `InMemoryTransactionalRepository` when `BLANKETRUN_TABLE` is unset):
```bash
npm run dev:api
```

In a second terminal, start the frontend (`http://localhost:5173`):
```bash
npm run dev:web
```

### Verification Commands
```bash
# 1. Governance, JSON, internal links, secret scan & TypeScript typecheck
node scripts/validate-gate.mjs --full

# 2. Scaffold, shared contracts, API concurrency & DynamoDB parity unit tests
npm test

# 3. Infra & Amplify guardrail tests
node --test infra/tests/infra.test.mjs

# 4. E2E suite (API claim + 201/409 race + mid-route reroute + web SPA + WCAG invariants)
node apps/web/e2e/run-e2e.mjs

# 5. Ownership & merge-conflict check (replace member4 with your role)
node scripts/check-conflicts.mjs --role member4
```

---

## 5. AWS Deployment, Seeding & Teardown Guide

### 1. Bundle Lambda Handlers & Deploy via AWS SAM
```bash
# Build standalone ESM bundles for Lambda API + Stream functions into infra/build/
node infra/scripts/bundle-lambdas.mjs

# Validate and deploy stack (creates BlanketRunTable, Lambdas, Function URL & 7-day LogGroups)
cd infra
sam build
sam deploy --guided
```
> Record the **`ApiUrl`** CloudFormation output (the Lambda Function URL).

### 2. Seed DynamoDB (`BlanketRunTable`)
```bash
# Direct DynamoDB seed (uses your AWS CLI credentials & region)
BLANKETRUN_TABLE=BlanketRunTable node infra/scripts/seed.mjs

# Or reset/seed via the deployed Lambda Function URL
node infra/scripts/seed.mjs --api-url https://<your-lambda-url>
```

### 3. Connect AWS Amplify Hosting ([amplify.yml](amplify.yml))
1. Connect your GitHub repository (`main` branch only to avoid extra build minutes).
2. Set environment variable **`VITE_API_URL`** to your `ApiUrl` output (without trailing slash).
3. Ensure Node.js 22 is active in Amplify Build Settings if the default build image uses an older Node version.
4. *(Optional CORS tightening)* Redeploy SAM with `AllowedOrigin=https://<your-app>.amplifyapp.com`.

### 4. Verify Live AWS Deployment End-to-End
```bash
E2E_API_URL=https://<your-lambda-url> E2E_WEB_URL=https://<your-app>.amplifyapp.com node apps/web/e2e/run-e2e.mjs
```

### 5. Teardown (When Finished)
To guarantee `$0.00` ongoing charges after demo/judging, delete the Amplify app in the Amplify Console, empty/delete the SAM artifact S3 bucket (`aws-sam-cli-managed-default-*`), and run:
```bash
cd infra && sam delete
```

---

## 6. Live Demo & Submission Checklist

- **Live App (AWS Amplify Hosting)**: https://blanketrun-9xb3mv.amplify.app
- **Live API (AWS Lambda Function URL)**: https://4txezpbjwp4sdym7po2cxhdb4u0kngam.lambda-url.ap-south-1.on.aws/
- **Demo Video (< 3:00 YouTube)**: https://youtu.be/taC3qaKSMJU

---

## 7. Mandatory AI Tools Disclosure (Winter Hacks)

In compliance with Winter Hacks submission rules, the following AI tools assisted during development of BlanketRun:
- **Antigravity AI Coding Assistant**: Used for multi-agent workflow governance (`AGENTS.md`, role charters in `.agents/roles/`), drafting TypeScript contracts/API/UI scaffolding, SAM IaC templates, E2E test suites, and documentation under human review.
- All architecture choices, security checks (OWASP Top 10), accessibility checks (WCAG 2.2 AA), AWS cost guardrails, and final deployments were verified and owned by the 4-person human engineering team.
