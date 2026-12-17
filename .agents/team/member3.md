# Member 3 — Volunteer Route, Mid-Route Reroute, Race Demo & Ledger (`member3`)

> **Session Start Rule**: Tell the AI agent *"I am member3"* so it enforces your exact scope and checks `node scripts/check-conflicts.mjs --role member3`.

## 1. Your Ownership & Boundaries
- **Branch Prefix**: `feat/m3-*`
- **Owned Paths**: `apps/web/src/features/claims/`, `apps/web/src/features/reroute/`, `apps/web/src/features/ledger/`, `apps/web/src/features/race-demo/`
- **NEVER Touch**: `services/api/`, `packages/shared/`, `infra/`, `apps/web/src/features/inventory/`, `apps/web/src/features/shelters/`, `apps/web/src/features/map/` (log requests in [TEAM_HANDOFF.md](../../TEAM_HANDOFF.md)).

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

### Stage 1 — Volunteer & "Hard Part" UX Flow Design (Hour 1–3 · Start Immediately)
Design the exact user journeys that prove **both Hard Parts** visually in the < 3-min demo video:
1. **Volunteer Route Flow**: `CLAIMED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED` (or `RELEASED`).
2. **Mid-Route Surplus Reroute Alert**: When `SURPLUS_REROUTE_REQUIRED` triggers, show the volunteer how many items in their trunk are now surplus and display top 3 nearby matching shelters sorted by urgency + distance (`km`).
3. **Simultaneous Race Proof Panel**: One button that fires 5 concurrent claim requests at once and renders a crisp winner/rejected breakdown (`201 Committed` vs `409 Conflict`).

### Stage 2 — Build Isolated Feature Components (Hour 3–18 · After `packages/shared` + `apps/web` Shell)
Wait for Member 1 (`packages/shared`) and Member 2 (`apps/web` initial shell) to land on `main`, then pull `main` and create `feat/m3-volunteer-flows`:
1. **`ClaimsPanel.tsx` (`features/claims/`)**:
   - Displays all active/completed `Claim` cards with status badge and `SURPLUS <N>` warning badge when affected.
   - Action buttons strictly match allowed state transitions (`Mark Picked Up`, `Start Route (In Transit)`, `Confirm Delivered`, `Release Back`).
   - Show countdown or lease expiry timestamp (`expiresAt`) so judges see abandoned-claim protection.
2. **`RerouteBanner.tsx` (`features/reroute/`)**:
   - Renders an accessible `role="alert"` banner whenever `rerouteSuggestions.length > 0`.
   - Lists each suggested target shelter (`shelterName`, `distanceKm`, `remainingNeed`, `urgency`) with a **1-Tap Reroute** button calling `reallocateClaim`.
3. **`RaceDemoPanel.tsx` (`features/race-demo/`)**:
   - **Judge-winning centerpiece**: Button **"Simulate 5 Volunteers Claiming Simultaneously"**.
   - Calls `POST /api/demo/race`, displays `1 Committed (201)` vs `4 Rejected (409 Conflict)`, shows per-volunteer outcome list (`vol-race-1..5`), and shows final live stock & incremented `version`.
4. **`LedgerPanel.tsx` (`features/ledger/`)**:
   - Displays immutable `LedgerEvent` audit rows (`COMMITTED`, `CONFLICT_REJECTED`, `REPLAYED`) with `action`, `detail`, and timestamp.
5. Hand off props contract to Member 2 via `TEAM_HANDOFF.md` if `App.tsx` needs new props wired.

### Stage 3 — Live End-to-End Proof Against AWS (Hour 18–36)
1. Test simultaneous race test against the real deployed **Lambda Function URL + DynamoDB**.
2. Test full mid-route flow: Volunteer claims 12 blankets → marks `IN_TRANSIT` → Shelter cuts need from 16 to 4 → `RerouteBanner` appears → 1-tap Reroute moves 8 blankets to nearby shelter → confirm `allocatedQty` & `LedgerPanel` update accurately.

### Stage 4 & 5 — Polish & Video Capture (Hour 36–72)
- Ensure `409 Conflict` and `RerouteBanner` messages are readable, high-contrast, and screen-reader announced (`aria-live="polite"`).
- Run `node scripts/check-conflicts.mjs --role member3` after every change and push every completed slice.
