# Member 4 — AWS Free-Tier Infra, QA, Security & Demo Lead (`member4`)

> **Session Start Rule**: Tell the AI agent *"I am member4"* so it enforces your exact scope and checks `node scripts/check-conflicts.mjs --role member4`.

## 1. Your Ownership & Boundaries
- **Branch Prefix**: `feat/m4-*`
- **Owned Paths**: `infra/`, `amplify.yml`, `apps/web/e2e/`, `README.md`, `scripts/`
- **NEVER Touch**: Feature code inside `services/api/src/` or `apps/web/src/features/` (log bug reports/audit requests in [TEAM_HANDOFF.md](../../TEAM_HANDOFF.md) for Member 1/2/3).

---

## 2. Step-by-Step Playbook (What to Do & When)

### Stage 0 — AWS Free Account, Budget Guardrails & Fork Setup (Hour 0–1 · Start Immediately)
1. Ensure all 4 teammates complete **WeMakeDevs + AWS Builder Center + SheerID** student verification.
2. **Fork** `https://github.com/ManojSingh3003/BlanketRun` into your own GitHub account, clone **your fork**, and add `upstream`:
   ```powershell
   git clone https://github.com/<YOUR_GITHUB_USERNAME>/BlanketRun.git
   cd BlanketRun
   git config core.hooksPath .githooks
   git remote add upstream https://github.com/ManojSingh3003/BlanketRun.git
   ```
3. Create a fresh **AWS Free Account Plan** (\$100 onboarding credits, auto-protection against surprise charges).
4. Immediately open **AWS Budgets** → create a **\$1 Cost Budget alert** emailed to all 4 teammates.
5. Create IAM developer credentials (avoid using root account daily) and verify `aws` CLI + `sam` CLI work locally.

### Stage 1 & 2 — Deploy Empty AWS Stack & Amplify Hosting Early (Hour 2–16)
On `feat/m4-aws-infra`:
1. Write **`infra/template.yaml`** (AWS SAM) strictly matching [aws-free-tier-architecture.md](../../references/aws-free-tier-architecture.md):
   - `BlanketRunTable`: `BillingMode: PROVISIONED` (`ReadCapacityUnits: 5`, `WriteCapacityUnits: 5` — permanently inside Always Free 25/25!), `TimeToLiveSpecification: expiresAt`, `StreamSpecification: NEW_AND_OLD_IMAGES`.
   - `BlanketRunApiFunction`: `nodejs22.x`, outside VPC (no NAT Gateway cost!), `FunctionUrlConfig` (`AuthType: NONE` with CORS — avoids API Gateway cost!).
2. Write **`amplify.yml`** for monorepo static SPA build (`apps/web/dist`).
3. Write **`infra/scripts/seed.mjs`** to seed initial `CollectionPoint`, `StockBundle`, and `ShelterRequest` items into `BlanketRunTable`.
4. Deploy stack to AWS on Day 1 (`sam build && sam deploy --guided`), connect GitHub repo to **AWS Amplify Hosting** (`VITE_API_URL` = Lambda Function URL), and share live URLs with team!

### Stage 3 & 4 — E2E Testing, Security, Accessibility & \$0 Verification (Hour 18–56)
On `feat/m4-qa-e2e`:
1. Write E2E smoke tests (`apps/web/e2e/`) verifying:
   - Claiming a bundle updates stock & version
   - Firing concurrent race rejects duplicates with `409 Conflict`
   - Mid-route shelter cut triggers `RerouteBanner` and 1-tap reallocation succeeds
2. Run **QA & Security Checks**:
   - `node scripts/validate-gate.mjs --full`
   - `npm test` (all unit + concurrency + scaffold tests)
   - `chrome_devtools` Lighthouse & keyboard accessibility check
   - Check **AWS Billing & Cost Management** → confirm current + forecasted spend is **\$0.00**.
3. If any bug or security/a11y issue appears in backend or UI code, **do not edit their code directly** — log exact repro steps in [TEAM_HANDOFF.md](../../TEAM_HANDOFF.md).

### Stage 5 — README, < 3-Minute Demo Video & Submission (Hour 56–72)
1. Write final **`README.md`**:
   - Problem statement + how both Hard Parts are solved
   - Architecture diagram (`Amplify` + `Lambda` + `DynamoDB`)
   - Live demo & repo setup instructions
   - **Mandatory AI Tools Disclosure** (required by Winter Hacks rules!)
2. Record **< 3:00 YouTube Video** (unlisted or public):
   - `0:00–0:25` Problem intro
   - `0:25–1:10` Live collection points, shelters & claim flow
   - `1:10–2:05` **Live Race Test (`201` vs `409 Conflict`) + Mid-Route Reroute proof**
   - `2:05–2:45` **Live AWS Console** (Amplify Hosting, Lambda logs/URL, DynamoDB `BlanketRunTable` items)
3. Open the YouTube link in an **Incognito browser** to prove it plays publicly, confirm GitHub repo is **Public**, and submit **3+ hours before the Dec 20 deadline**.
