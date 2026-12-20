# BlanketRun — Technical Decisions & Iteration Log (`DECISIONS.md`)

> Architecture Decision Records (ADRs) and iteration cycle logs. Every non-trivial technical choice, trade-off, and iteration outcome is recorded here so context survives across sessions and agents.

---

## Architecture Decision Records (ADRs)

### ADR-001: Project Governance & Context-Budget Architecture
- **Date**: 2026-12-17
- **Status**: Accepted
- **Owner**: Architecture Engineer
- **Context**: Antigravity caps `AGENTS.md` at 24,000 bytes and shares a 20,000-token budget across always-on rules. Stuffing full OWASP, WCAG, and tool references directly into `AGENTS.md` causes truncation and context bloat.
- **Decision**: Keep `AGENTS.md` concise (~6–8 KB) as the enforceable rule contract, move deep role charters to `.agents/roles/`, deep verified specs to `./references/`, persistent state to `MEMORY.md`, operational pipelines to `WORKFLOWS.md`, and iteration logs here in `DECISIONS.md`.
- **Consequences**: Fast context loading, zero truncation risk, progressive disclosure for specialized agents.

### ADR-002: Scoped Skills & Plugin Packaging inside `.agents/`
- **Date**: 2026-12-17
- **Status**: Accepted
- **Owner**: Architecture Engineer
- **Context**: The user uses `ponytail`, `design-taste-frontend`, RTK token-efficiency workflows, and MCP tools across projects. BlanketRun needs project-scoped reproducibility without mutating global machine state or shipping broken MCP configs.
- **Decision**:
  1. Register curated skills in `.agents/skills.json` (`ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`, `design-taste-frontend`, `rtk-token-efficiency`, `production-readiness-gates`).
  2. Package MCP configuration cleanly inside `.agents/plugins/blanketrun-mcp/` (`plugin.json` + `mcp_config.example.json`), keeping active `mcp_config.json` strictly valid (`mcpServers: {}`) until stack-specific servers (e.g., `ponytail-mcp` with `npm install`, Postgres, GitHub, Context7) are explicitly enabled.
- **Consequences**: Zero startup errors for missing binaries; one-step activation when the user picks their stack and external services.

### ADR-003: Stack-Agnostic, Zero-Dependency Quality Gates on Day Zero
- **Date**: 2026-12-17
- **Status**: Accepted
- **Owner**: QA & Security Engineer + Deployment Engineer
- **Context**: BlanketRun's application stack is not yet specified, but automated testing, linting, type-checking, and security checks must work immediately and scale once code is added.
- **Decision**: Use verified local `Node.js v22.20.0` (`node --test`, `scripts/validate-gate.mjs`) + `.editorconfig` + `.githooks/` (`pre-commit`, `pre-push`) + `.github/workflows/ci.yml` as the immediate runnable baseline, with auto-detection hooks for Node/TypeScript (`tsc`, `eslint`, `npm audit`) and Python (`ruff`, `mypy`, `pytest`, `pip-audit`).
- **Consequences**: Every check runs today with zero `npm install`, and automatically enforces stack-specific linters/typecheckers the moment `package.json` or `pyproject.toml` is introduced.

### ADR-004: Five-Role Agent Pipeline
- **Date**: 2026-12-17
- **Status**: Accepted
- **Owner**: Design, Architecture, Development, QA & Security, Deployment Engineers
- **Decision**: Enforce explicit separation of concerns across 5 roles (`Design → Architecture → Development → QA & Security → Deployment`) with documented handoff contracts and non-negotiable OWASP/WCAG AA gates.

### ADR-005: Zero-Cost AWS Free Tier Tech Stack & Team-of-4 Monorepo
- **Date**: 2026-12-17
- **Status**: Accepted
- **Owner**: Architecture Engineer + Deployment Engineer
- **Context**: Blanket Run competes in **Winter Hacks (WeMakeDevs × AWS, Dec 17–20, 2026)** with a **team of 4** and **$0 budget**. The problem statement specifies `Amplify`, `Lambda`, and `DynamoDB`, and its core challenge is preventing concurrent double-claims and handling mid-route shelter need changes.
- **Decision**:
  1. **Frontend (`apps/web`)**: React + Vite + TypeScript + Tailwind CSS + Leaflet/OpenStreetMap hosted as a **static SPA on AWS Amplify Hosting** (avoids SSR compute costs; zero paid map APIs).
  2. **Backend (`services/api`)**: Node.js 22 / TypeScript **AWS Lambda** exposed via **Lambda Function URL** (Always Free 1M req/mo + 400k GB-s/mo; avoids API Gateway costs).
  3. **Database & Concurrency (`infra/template.yaml`)**: **Amazon DynamoDB** Single-Table in **Provisioned Mode (5 RCU / 5 WCU)** (permanently inside Always Free 25 RCU/WCU & 25 GB), using `TransactWriteItems` + optimistic locking (`version`) + idempotency keys + TTL claim leases + Streams.
  4. **Local Parity ($0 Offline Dev)**: Pure domain services depend on a `StockRepository` port (`DIP`) backed by either `DynamoDbStockRepository` (AWS) or `InMemoryTransactionalRepository` (exact CAS/transaction parity for local dev & `node --test` concurrency tests).
  5. **Conflict-Free 4-Person Ownership**: Strict folder ownership and common domain glossary enforced in `TEAM_PLAN.md` + `scripts/check-conflicts.mjs`.
- **Consequences**: $0 infrastructure spend under Free Account Plan + Always Free quotas; zero merge-conflict bottlenecks across 4 teammates; instant local concurrency testing.

---

## Iteration Cycles Log

### Iteration 0 — Production Governance & Repo Scaffold
- **Date**: 2026-12-17
- **Goal**: Establish production-grade project skeleton, audit local tools/skills/MCP, define 5 agent roles, configure automated quality/security gates, and populate `./references/`.
- **Changes**:
  - Initialized Git repo on `main` with `.githooks`, `.editorconfig`, `.gitignore`.
  - Created `AGENTS.md`, `MEMORY.md`, `DECISIONS.md`, `WORKFLOWS.md`.
  - Configured `.agents/skills/`, `.agents/skills.json`, `.agents/roles/`, `.agents/plugins/blanketrun-mcp/`.
  - Added `./references/` verified documentation, `scripts/validate-gate.mjs`, `tests/scaffold.test.mjs`, and `.github/workflows/ci.yml`.
- **Verification**: Validated via `node scripts/validate-gate.mjs --full` and `node --test tests/*.test.mjs`.
- **Next Iteration**: Receive BlanketRun product requirements and lock ADR-005 (Tech Stack & Architecture).

### Iteration 1 — Shared Contracts & Atomic Backend (`Member 1`)
- **Date**: 2026-12-17
- **Goal**: Lock Stage 1 domain contracts (`packages/shared`) and implement `services/api` with full DynamoDB/in-memory transactional parity.
- **Changes**:
  - Defined `CollectionPoint`, `StockBundle`, `ShelterRequest`, `Claim`, `LedgerEvent`, `zod` boundary schemas, and `haversineDistanceKm` / `computeRerouteSuggestions`.
  - Implemented `BlanketRunService`, `InMemoryTransactionalRepository`, `DynamoDbStockRepository` (`TransactWriteCommand`, optimistic `version`, idempotency keys, TTL `expiresAt`), Lambda HTTP handler, and DynamoDB Stream alert processor.
- **Verification**: `npm test` (including concurrent claim race & DynamoDB mock tests) and CI build green.

### Iteration 2 — Accessible Dispatch UI, Relief Map & Volunteer Workflows (`Members 2 & 3`)
- **Date**: 2026-12-18 to 2026-12-20
- **Goal**: Build WCAG 2.2 AA frontend (`apps/web`) covering Inventory, Shelters, Leaflet Map, Claims lifecycle, Mid-Route Reroute Banner, 5-Volunteer Race Demo, and Audit Ledger.
- **Changes**:
  - Created semantic tokens (`tokens.css`), UI primitives (`Card`, `Button`, `Badge`, `AlertBanner`, `SkipLink`), `InventoryBoard`, `ShelterBoard`, `ReliefMap`, and visibility-aware polling in `App.tsx`.
  - Integrated Member 3 panels (`ClaimsPanel`, `RerouteBanner`, `RaceDemoPanel`, `LedgerPanel`), fixed `remainingQty` accounting and `DELIVERED` stock conservation across both stores.

### Iteration 3 — Serverless IaC, E2E Suite & Windows ESM Hardening (`Member 4`)
- **Date**: 2026-12-19 to 2026-12-20
- **Goal**: Configure `$0`-safe SAM + Amplify deployment and end-to-end verification.
- **Changes**:
  - Added `infra/template.yaml` (Provisioned `5/5` DynamoDB table capped at `25`, 7-day LogGroups, Node 22 `arm64` Lambda Function URL, filtered DynamoDB Stream), `amplify.yml`, `infra/scripts/bundle-lambdas.mjs`, `infra/scripts/seed.mjs`, and `apps/web/e2e/`.
  - Fixed Windows Node 22 `spawnSync *.cmd EINVAL` in bundler/seeder/E2E helpers.

### Iteration 4 — Pre-Demo Judge Polish & Live DynamoDB Parity Hardening
- **Date**: 2026-12-20
- **Goal**: Eliminate live-AWS differences and sharpen judge demo visibility before deployment & recording.
- **Changes**:
  - Added paginated + sorted `ScanCommand` and `CONFLICT_REJECTED` `LedgerEvent` logging on `TransactionCanceledException` in `DynamoDbStockRepository`.
  - Exposed active storage engine (`dynamodb` vs `memory`) via `/healthz` and added a live storage badge, 4-metric Operational Summary bar, empty-table 1-click seed prompt, reset nonce cleanup, and inline SVG favicon in `apps/web`.
  - Synced `MEMORY.md` and `DECISIONS.md` to current shipped state.
