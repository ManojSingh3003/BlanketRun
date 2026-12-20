# BlanketRun — Persistent Project Memory (`MEMORY.md`)

> Living knowledge base for **BlanketRun**. Store verified facts, architecture state, constraints, environment realities, and lessons learned. Never store secrets or unverified assumptions.

## 1. Project Snapshot

- **Project Name**: BlanketRun (`Blanket Run` — Winter Hacks, WeMakeDevs × AWS, Dec 17–20, 2026)
- **Root Directory**: `c:\My_Files\PROJECTS\BlanketRun`
- **Status**: Full monorepo application implemented & integrated across Members 1–4 (`packages/shared`, `services/api`, `apps/web`, `infra`); hardened for live AWS DynamoDB parity and Windows ESM Lambda bundling; awaiting final AWS SAM + Amplify deployment and `< 3 min` demo video submission.
- **Team Size & Budget**: Team of 4 students; **$0 budget** (fresh AWS Free Account Plan + Always Free quotas + 100% open-source libraries).
- **Problem Statement**: Turn donated winter blankets/jackets at collection points into trackable shelter deliveries; solve **(1) concurrent double-claims** and **(2) mid-route shelter need changes**.
- **Locked Tech Stack (ADR-005)**:
  - **Frontend**: React + Vite + TypeScript + Tailwind CSS + Leaflet/OSM on **AWS Amplify Hosting** (static SPA)
  - **Backend**: Node.js 22 TypeScript on **AWS Lambda** (Lambda Function URL, zero API Gateway cost)
  - **Database**: **Amazon DynamoDB** (Single-Table, Provisioned `5 RCU / 5 WCU`, `TransactWriteItems`, TTL leases, Streams)
  - **Validation & Testing**: `zod`, `tsc --noEmit`, `node --test`, `InMemoryTransactionalRepository` local parity
- **Submission Requirements (Winter Hacks)**: Public GitHub repo (all commits Dec 17–20, 2026), `< 3 min` YouTube video (public/unlisted, tested in incognito) proving live AWS usage, README documenting AI tools used.

## 2. Verified Local Environment (Audited 2026-12-17)

| Tool / Asset | Status | Verified Path / Version | Notes |
|---|---|---|---|
| Git | Installed | `git version 2.49.0.windows.1` | Repo initialized on `main`; `core.hooksPath = .githooks` |
| Node.js | Installed | `v22.20.0` | Built-in `node --test` runner available (zero-dep tests) |
| npm / npx | Installed | `npm 11.12.1` | Available for JS/TS tooling & MCP packages |
| Python | Installed | `Python 3.11.0` | Available for Python services / tooling |
| `pnpm`, `uv`, `gh` | Not installed globally | — | Install only if chosen stack requires them |
| `rtk` (CLI compressor) | Not installed globally | — | Configured token-efficiency fallback skill in `.agents/skills/rtk-token-efficiency/` |
| `ponytail` skill suite | Configured locally | `.agents/skills/ponytail*` | Sourced from verified local v4.8.3 (`ponytail`, `review`, `audit`, `debt`, `gain`, `help`) |
| `design-taste-frontend` | Configured locally | `.agents/skills/design-taste-frontend/` | Anti-slop UI/UX skill for Design Engineer role |
| `chrome_devtools` MCP | Active globally | Antigravity built-in MCP (37 tools) | Browser UI, DOM/CSS, Lighthouse, network/console audits |
| Global CLI Skill Library | Available | `C:\Users\manbe\.gemini\antigravity-cli\skills` | 1,586 domain skills indexed in `references/tools-skills-mcp-audit.md` |

## 3. Antigravity Platform Constraints (Verified)

- **`AGENTS.md` Budget**: Capped at **24,000 bytes** per file and **20,000 tokens** aggregate across always-on rules (`agy-customizations/docs/rules.md`). Keep `AGENTS.md` concise and link bulky documentation into `./references/`.
- **Skills Discovery**: `.agents/skills.json` registers workspace skill folders (`one level deep` per entry).
- **Plugin & MCP Scoping**: `.agents/plugins/<name>/` bundles `plugin.json`, `mcp_config.json`, `hooks.json`, `rules/`, and `skills/`.
- **Hooks Payload**: Antigravity `hooks.json` uses strict **camelCase** protojson keys on stdin/stdout (`hooks.md`).
- **Windows Shell**: Default agent shell is Windows PowerShell 5.1 (no `&&` / `||` chaining; use `;` and `$LASTEXITCODE`).
- **Git Collaboration Model**: Repo owner (`member1`, `ManojSingh3003`) works on feature branches + PRs directly in `origin`; teammates (`member2`–`member4`) fork `ManojSingh3003/BlanketRun`, sync `upstream/main`, and submit Cross-Fork PRs into `ManojSingh3003/BlanketRun:main`.
- **Communication Preference**: Always respond to the user in **English only**.

## 4. Key Architectural & Process Invariants

- Every implementation follows the 5-role pipeline: **Design → Architecture → Development → QA & Security → Deployment**.
- Ponytail minimalism never overrides **trust-boundary validation**, **data-loss protection**, **OWASP security**, or **WCAG 2.2 AA accessibility**.
- All technical references in `./references/` must be verified against official docs or inspected local artifacts.

## 5. Current Pre-Submission Action Items
  - [x] Product vision, hackathon rules & problem statement locked (`Winter Hacks` — `Blanket Run`)
  - [x] Tech stack locked at $0 AWS Free Tier (ADR-005)
  - [x] Full monorepo implemented, cross-checked, and verified locally (`validate-gate`, unit tests, infra tests, E2E suite)
  - [x] Fresh AWS Free Account Plan verified + `$1` AWS Budget alarm configured
  - [x] Deploy `BlanketRunTable`, `blanketrun-api` Lambda Function URL (`ap-south-1`), and AWS Amplify Hosting (`https://blanketrun-9xb3mv.amplify.app`), seed DynamoDB, update `README.md` Section 6 URLs, and record `< 3 min` YouTube video (`https://youtu.be/taC3qaKSMJU`)
  - [ ] Confirm SheerID verification for all 4 teammates and submit on WeMakeDevs portal (teardown AWS resources after judging)
