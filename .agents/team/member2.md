# Member 2 — Design System, Collection Points, Shelters & Map (`member2`)

> **Session Start Rule**: Tell the AI agent *"I am member2"* so it enforces your exact scope and checks `node scripts/check-conflicts.mjs --role member2`.

## 1. Your Ownership & Boundaries
- **Branch Prefix**: `feat/m2-*`
- **Owned Paths**: `apps/web/src/styles/`, `apps/web/src/components/ui/`, `apps/web/src/features/inventory/`, `apps/web/src/features/shelters/`, `apps/web/src/features/map/`, `apps/web/src/App.tsx`, `apps/web/src/lib/`
- **NEVER Touch**: `services/api/`, `packages/shared/`, `infra/`, `apps/web/src/features/claims/`, `apps/web/src/features/reroute/`, `apps/web/src/features/race-demo/`, `apps/web/src/features/ledger/` (log requests in [TEAM_HANDOFF.md](../../TEAM_HANDOFF.md)).

---

## 2. Step-by-Step Playbook (What to Do & When)

### Stage 0 — Setup (Hour 0–1 · Fork Workflow)
1. Complete **WeMakeDevs + AWS Builder Center + SheerID** student verification.
2. **Fork** `https://github.com/ManojSingh3003/BlanketRun` into your own GitHub account, clone **your fork**, and register `upstream`:
   ```powershell
   git clone https://github.com/<YOUR_GITHUB_USERNAME>/BlanketRun.git
   cd BlanketRun
   git config core.hooksPath .githooks
   git remote add upstream https://github.com/ManojSingh3003/BlanketRun.git
   ```
3. Always sync `upstream/main` before starting work or running `npm install`, push to your fork (`origin`), and open a Pull Request into `ManojSingh3003/BlanketRun:main`.

### Stage 1 — UI Design & Accessibility Spec (Hour 1–3 · Start Immediately)
1. Design the 4-panel dashboard layout (`Collection Points`, `Nearby Shelters`, `Volunteer Route & Reroute`, `Race Proof & Ledger`) + explicit UI states (`loading`, `empty`, `error`, `409 Conflict`, `SURPLUS_REROUTE_REQUIRED`).
2. Lock **WCAG 2.2 AA** tokens (`tokens.css`): >= 4.5:1 text contrast, visible `:focus-visible` ring, semantic landmarks (`<header>`, `<main>`), `skip-link`, `prefers-reduced-motion`, 24x24px+ touch targets.
3. Wait for Member 1 to merge Stage 1 `packages/shared` to `main`, then pull `main`.

### Stage 2 — Frontend Shell, Inventory, Shelters & Free Map (Hour 3–18)
On `feat/m2-ui-boards`:
1. Initialize `apps/web/` (React + Vite + TypeScript + Tailwind/CSS tokens) importing `@blanketrun/shared`.
2. Build `apiClient.ts` talking to `VITE_API_URL` (defaults to `http://localhost:4000` for free local dev) with clean `409 Conflict` error parsing.
3. Build **Collection Points & StockBundles Board** (`features/inventory/`):
   - Show each `CollectionPoint`, its `StockBundle` items, `availableQty`, `reservedQty`, and optimistic lock `v<version>` badge.
   - Include shelter selector, quantity input, and **Claim Pickup** button passing `expectedBundleVersion` + unique `idempotencyKey`.
4. Build **Nearby Shelter Requests Board** (`features/shelters/`):
   - Show `needQty`, `allocatedQty`, `deliveredQty`, `remaining`, `urgency` (`HIGH`/`MEDIUM`/`LOW`), and `needStatus`.
   - Include **"Cut Need Mid-Route"** and **"Cancel Need"** actions so mid-route changes can be triggered live in the demo.
5. Build **Free Interactive Map** (`features/map/`):
   - Use **Leaflet + OpenStreetMap** (\$0, no API key/credit card) showing `CollectionPoint` pins, `ShelterRequest` pins (colored by urgency/status), and Haversine distance.
6. Build thin `App.tsx` shell with:
   - Role switcher (`VOLUNTEER`, `COORDINATOR`, `SHELTER`) + **Reset Seed Data** button
   - Visibility-aware polling (`document.visibilityState === 'visible'`) so idle tabs invoke 0 extra Lambdas (\$0 guardrail!)
   - Clean mount slots for Member 3's `<ClaimsPanel />`, `<RerouteBanner />`, `<RaceDemoPanel />`, `<LedgerPanel />`.

### Stage 3 — Wire Live API & Collaborate With Member 3 (Hour 18–36)
1. Pull `main` after Member 1 & Member 3 merge.
2. Plug in Member 4's deployed **Lambda Function URL** (`VITE_API_URL`).
3. Verify `409 Conflict` banner refreshes live stock immediately so the user sees the updated count without reloading.

### Stage 4 & 5 — WCAG 2.2 AA Polish & Demo Support (Hour 36–72)
- Run keyboard-only navigation check (`Tab`, `Enter`, `Escape`) and Lighthouse accessibility audit (`>= 95`).
- Run `node scripts/check-conflicts.mjs --role member2`, rebase onto `main`, and push every finished slice.
