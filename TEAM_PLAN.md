# BlanketRun — Complete Hackathon Pathway, Team Ownership & Conflict Plan (`TEAM_PLAN.md`)

> **No app code is pre-written here.** Read this complete pathway first so all 4 teammates know **what** they own, **when** to start, **which common terms** to use, and **how** to verify zero conflicts after every change.
>
> **One-Time Setup (Owner vs. Forking Teammates)**:
> - **Member 1 (`ManojSingh3003`, Repo Owner)** — uses feature branches directly on `origin` (GitHub does not allow forking your own personal repo):
>   ```powershell
>   cd c:\My_Files\PROJECTS\BlanketRun
>   git config core.hooksPath .githooks
>   ```
>   Recommended GitHub setting on `ManojSingh3003/BlanketRun` (**Settings → Branches → Add branch ruleset** on `main`): require a Pull Request before merging + require `Governance, Security & Automated Tests` CI check to pass.
> - **Members 2, 3, 4 (Teammates)** — **Fork** `https://github.com/ManojSingh3003/BlanketRun` on GitHub first, then clone your fork and add `upstream`:
>   ```powershell
>   git clone https://github.com/<YOUR_GITHUB_USERNAME>/BlanketRun.git
>   cd BlanketRun
>   git config core.hooksPath .githooks
>   git remote add upstream https://github.com/ManojSingh3003/BlanketRun.git
>   ```

---

## 0. Individual Teammate Playbooks (Read Yours First)

| Teammate | Role & Focus | Full Step-by-Step Guide |
|---|---|---|
| **Member 1 (`member1`)** | Backend, Shared Contracts & Concurrency | [member1.md](./.agents/team/member1.md) |
| **Member 2 (`member2`)** | Design System, Inventory, Shelters & Map | [member2.md](./.agents/team/member2.md) |
| **Member 3 (`member3`)** | Volunteer Route, Reroute, Race Demo & Ledger | [member3.md](./.agents/team/member3.md) |
| **Member 4 (`member4`)** | AWS Free-Tier Infra, QA, Security & Demo | [member4.md](./.agents/team/member4.md) |

---

## 1. End-to-End Hackathon Pathway (Dec 17–20, 2026)

### Stage 0 — Rules, Accounts & Guardrails (Hour 0–1 · All 4 Members)
1. **Individual Registration**: All 4 teammates create their own **WeMakeDevs** account + **AWS Builder Center** profile + complete **SheerID student verification** (mandatory for prizes & Amazon fast-track interviews).
2. **Fresh AWS Free Account Plan**: Create 1 shared team AWS account on the **Free Account Plan** (\$100 onboarding credits, auto-stops before paid charges). Immediately set a **\$1 AWS Budget alert** emailed to all 4 members. Create per-member IAM credentials (do not share root login).
3. **Public GitHub Repo**: Push this governance/pathway skeleton to `main`. Keep **all commits inside Dec 17–20, 2026** (matching hackathon dates is mandatory).

### Stage 1 — Blueprint & Contract Freeze (Hour 1–3 · Before Writing App Code)
1. **Member 1 (Backend Lead)** defines the shared TypeScript contracts & `zod` schemas in `packages/shared/` (`CollectionPoint`, `StockBundle`, `ShelterRequest`, `Claim`, `LedgerEvent`, `409 Conflict` payload) and locks the DynamoDB single-table key design ([aws-free-tier-architecture.md](./references/aws-free-tier-architecture.md)).
2. **Members 2 & 3 (Frontend)** finalize the 4-panel wireframe + state matrix (loading, empty, error, `409 Conflict`, `SURPLUS_REROUTE_REQUIRED`) + WCAG 2.2 AA checklist.
3. **Member 4 (AWS Infra & QA)** prepares `infra/template.yaml` (SAM: DynamoDB Provisioned `5 RCU / 5 WCU`, TTL `expiresAt`, Stream + Lambda Function URL) and connects **AWS Amplify Hosting**.
4. **Gate**: Merge `packages/shared/` to `main` (`v1.0` contract freeze). Everyone pulls `main` before Stage 2.

### Stage 2 — Parallel Build Without Merge Conflicts (Hour 3–18)
- **Member 1** builds `services/api/`: pure SOLID `BlanketRunService`, `StockRepository` port, `InMemoryTransactionalRepository` (for \$0 local dev/tests), `DynamoDbStockRepository` (`TransactWriteCommand`), and the 10-way concurrent claim test.
- **Member 2** builds `apps/web/` shell + `inventory/`, `shelters/`, and `map/` (Leaflet + OpenStreetMap, Haversine distance, WCAG 2.2 AA tokens).
- **Member 3** builds `apps/web/` volunteer/proof flows: `claims/`, `reroute/` (Mid-route surplus banner + 1-tap Reallocate), `race-demo/` (5-volunteer simultaneous race proof button), and `ledger/`.
- **Member 4** deploys the empty DynamoDB + Lambda stack via `sam deploy`, configures `amplify.yml`, writes `infra/scripts/seed.mjs`, and sets up Playwright/a11y smoke checks.

### Stage 3 — Live AWS Integration & Both Hard Parts (Hour 18–36)
1. Member 4 shares the deployed **Lambda Function URL** (`VITE_API_URL`).
2. Members 2 & 3 switch frontend from local API (`localhost:4000`) to the live AWS Lambda URL.
3. Team tests both **Hard Parts** end-to-end against real **DynamoDB**:
   - **Hard Part 1**: Two simultaneous claims on the same bundle → 1 commits (`201`), 1 rejects (`409 Conflict`), stock never goes negative.
   - **Hard Part 2**: Shelter cuts/cancels need while a claim is `IN_TRANSIT` → volunteer sees `SURPLUS_REROUTE_REQUIRED` + ranked nearby shelters → 1-tap Reallocate moves surplus atomically.

### Stage 4 — QA, Accessibility, Security & \$0 Cost Audit (Hour 36–56)
- **QA & Security (Role 4)**: Run automated tests, verify `zod` boundary validation, run `chrome_devtools` Lighthouse + keyboard-only WCAG 2.2 AA pass, run `ponytail-review` to cut bloat.
- **Cost & SRE Check (Role 5)**: Confirm AWS Billing dashboard shows **\$0.00**, DynamoDB is **Provisioned `5/5`** (not unmonitored high-traffic On-Demand), and polling only runs when `document.visibilityState === 'visible'`.

### Stage 5 — Demo Video (< 3 Min), README & Early Submit (Hour 56–72)
- **Record < 3:00 YouTube Video** (unlisted or public):
  - `0:00–0:25` Problem & why naive volunteer stock fails.
  - `0:25–1:10` Live collection points, shelter requests & volunteer claim flow.
  - `1:10–2:05` **Live Proof of Both Hard Parts**: simultaneous race test (`409 Conflict`) + mid-route shelter change → instant reroute.
  - `2:05–2:45` Real AWS Console proof (Amplify Hosting, Lambda logs/URL, DynamoDB table items & transaction ledger).
- **Pre-Submit Verification**: Test YouTube link in **Incognito**, confirm `README.md` documents **AI tools used** + architecture diagram, submit **3+ hours before deadline**.

---

## 2. Strict Folder Ownership (Zero Merge-Conflict Map)

**Golden Rule**: Never edit files outside your owned folders without posting in team chat and getting owner sign-off.

| Member | Branch Prefix | Owned Paths (Exclusive Write Access) | DO NOT EDIT |
|---|---|---|---|
| **Member 1 — Backend & Concurrency Lead** | `feat/m1-*` | `packages/shared/` *(Stage 1 lock)*, `services/api/src/domain/`, `services/api/src/store/`, `services/api/src/handlers/`, `services/api/src/router.ts`, `services/api/tests/` | `apps/web/`, `infra/` |
| **Member 2 — Design, Inventory, Shelters & Map** | `feat/m2-*` | `apps/web/src/styles/`, `apps/web/src/components/ui/`, `apps/web/src/features/inventory/`, `apps/web/src/features/shelters/`, `apps/web/src/features/map/`, `apps/web/src/App.tsx`, `apps/web/src/lib/` | `services/api/`, `apps/web/src/features/claims/`, `apps/web/src/features/reroute/`, `apps/web/src/features/race-demo/` |
| **Member 3 — Volunteer Route, Reroute & Race Demo** | `feat/m3-*` | `apps/web/src/features/claims/`, `apps/web/src/features/reroute/`, `apps/web/src/features/ledger/`, `apps/web/src/features/race-demo/` | `services/api/`, `apps/web/src/features/inventory/`, `apps/web/src/features/shelters/` |
| **Member 4 — AWS Infra, Seed, QA & Demo** | `feat/m4-*` | `infra/`, `amplify.yml`, `apps/web/e2e/`, `README.md`, `scripts/` | Feature internals inside `services/api/src/` or `apps/web/src/features/` |

---

## 3. Common Terms & Ubiquitous Glossary (Everyone Must Use Exact Names)

Never invent synonyms (`hub`, `depot`, `drop`, `assignment`, `order`) in code, UI labels, API routes, or the demo video:

| Canonical Term | Type / Value | Meaning |
|---|---|---|
| **`CollectionPoint`** | `cpId` (`CP#<id>`) | Physical donation drop-off location holding winter stock |
| **`StockBundle`** | `bundleId`, `category`, `size`, `availableQty`, `reservedQty`, `version` | Counted group of donated items at a `CollectionPoint` |
| **`ItemCategory`** | `"blankets" \| "jackets" \| "thermals"` | Supported winter relief item categories |
| **`ShelterRequest`** | `requestId`, `shelterId`, `needQty`, `allocatedQty`, `deliveredQty`, `needStatus`, `needVersion` | What a nearby shelter has asked for |
| **`NeedStatus`** | `"OPEN" \| "PARTIAL" \| "FULFILLED" \| "CANCELLED"` | Lifecycle of a `ShelterRequest` |
| **`Claim`** | `claimId`, `volunteerId`, `cpId`, `bundleId`, `requestId`, `qty`, `status`, `expiresAt`, `version` | Volunteer pickup reservation connecting a `StockBundle` to a `ShelterRequest` |
| **`ClaimStatus`** | `"CLAIMED" \| "PICKED_UP" \| "IN_TRANSIT" \| "DELIVERED" \| "REALLOCATED" \| "RELEASED"` | Strict volunteer delivery state machine |
| **`version` / `needVersion`** | positive integer | Optimistic concurrency token incremented on every stock/need mutation |
| **`idempotencyKey`** | UUID / client request key | Prevents duplicate claims on double-click or flaky mobile retries |
| **`expiresAt`** | Unix epoch seconds (DynamoDB TTL) | Automatic pickup lease timeout so abandoned claims release stock back |
| **`CONFLICT_STALE_VERSION`** | HTTP `409 Conflict` | Returned when two volunteers race for the same `StockBundle` or shelter need changed |
| **`SURPLUS_REROUTE_REQUIRED`** | Flag / Alert state | Triggered when `needQty` drops below an `IN_TRANSIT` volunteer's carried `qty` |
| **`LedgerEvent`** | `eventId`, `txId`, `action`, `actorId`, `delta`, `outcome`, `timestamp` | Immutable audit log entry (`COMMITTED` or `CONFLICT_REJECTED`) |

---

## 4. Mandatory Check After EVERY Change (Conflict & Gate Ritual)

After every edit (and before every `git commit` or `git push`), run:

```powershell
# Runs conflict-marker scan, git unmerged check, role boundary check, secret scan & governance gates
node scripts/check-conflicts.mjs

# Or check strictly against your role (member1 | member2 | member3 | member4)
node scripts/check-conflicts.mjs --role member2
```

### Safe Git Flow (Owner Branch/PR + Teammate Fork/PR)
1. **Sync `main` before starting any slice**:
   - **Member 1 (Owner)**: `git checkout main; git pull origin main; git checkout -b feat/m1-<task>`
   - **Members 2–4 (Forks)**: `git checkout main; git fetch upstream; git merge upstream/main; git push origin main; git checkout -b feat/m<N>-<task>`
2. **Respect lockfiles & shared files**: Member 1 initializes root `package.json` workspaces + `packages/shared/` first in Stage 1. Teammates must sync `upstream/main` before running `npm install` or adding packages to avoid `package-lock.json` conflicts.
3. **Cross-member requests**: Need a change or audit in another member's files? **Do NOT touch their files** — sync `main` first, then write a full-context entry in [TEAM_HANDOFF.md](./TEAM_HANDOFF.md).
4. **Check after every edit**: `node scripts/check-conflicts.mjs --role member<N>`
5. **Rebase, push & open Pull Request**:
   - **Member 1 (Owner)**: `git fetch origin; git rebase origin/main` → re-run conflict check → `git push -u origin feat/m1-<task>` → open PR into `main` and merge after CI passes.
   - **Members 2–4 (Forks)**: `git fetch upstream; git rebase upstream/main` → re-run conflict check → `git push -u origin feat/m<N>-<task>` → open Cross-Fork PR into `ManojSingh3003/BlanketRun:main` (if conflicts appear, resolve locally, run `git rebase --continue`, and `git push --force-with-lease origin feat/m<N>-<task>`).
