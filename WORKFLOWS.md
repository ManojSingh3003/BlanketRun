# BlanketRun — Engineering Workflows (`WORKFLOWS.md`)

> Standard operating procedures for **Development**, **Testing**, **Debugging**, **Security/Accessibility QA**, and **Deployment**.

---

## 1. Development Workflow (5-Role Feature Lifecycle)

1. **Intake & Design (Role 1 — Design Engineer)**
   - Clarify user goal, persona, and acceptance criteria.
   - Define UI flow, states (loading, empty, error, success), responsive breakpoints, design tokens, and WCAG 2.2 AA checklist.
2. **Design Review & ADR (Role 2 — Architecture Engineer)**
   - Define module boundaries (SOLID/OOP), data/API schemas, and trust boundaries.
   - Check Ponytail rungs 1–4 before introducing new abstractions or dependencies.
   - Log non-trivial choices in `DECISIONS.md`.
3. **Implementation (Role 3 — Development Engineer)**
   - Work on a scoped branch (`feat/<slug>` or `fix/<slug>`).
   - Trace existing callers first; implement the smallest clean diff with strict types and boundary validation.
   - Write unit tests alongside code; mark intentional simplifications with `ponytail:` comments.
   - Run local gate: `node scripts/validate-gate.mjs --full`.
4. **Verification & Hardening (Role 4 — QA & Security Engineer)**
   - Run full test suite, typecheck, lint, secret scan, OWASP checklist, and WCAG 2.2 AA audit (using `chrome_devtools` MCP for live UI).
   - Run `/ponytail-review` mindset on the diff to strip accidental bloat without touching safety guards.
5. **Release (Role 5 — Deployment & SRE Engineer)**
   - Verify CI pipeline green, update `MEMORY.md` / `DECISIONS.md` if architecture changed, tag/release with rollback plan.

---

## 2. Testing Workflow (Pyramid & Quality Gates)

| Layer | Scope | Target Speed | Trigger |
|---|---|---|---|
| **Scaffold & Config Gate** | `node scripts/validate-gate.mjs --full` & `node --test tests/*.test.mjs` | < 2s | Pre-commit, Pre-push, CI |
| **Unit Tests** | Pure domain logic, SOLID services, edge cases | < 10s | Every commit / PR |
| **Integration Tests** | API routes, DB/storage adapters, authz boundaries | < 60s | Pre-push / CI |
| **E2E & Accessibility** | Critical user journeys, keyboard nav, contrast/ARIA (Playwright / Axe / `chrome_devtools` Lighthouse) | < 3m | Pre-release / UI PRs |
| **Security & Deps** | Secret scanning, SAST, `npm audit` / `pip-audit` | < 30s | Pre-push / CI |

**Regression Rule**: Every bug fix MUST add a failing test that reproduces the root cause before fixing, then verify it passes.

---

## 3. Debugging Workflow (Root-Cause Protocol)

1. **Reproduce Deterministically**: Capture exact command/input, environment, and expected vs. actual behavior.
2. **Isolate & Trace End-to-End**: Read the full call chain; use `git log -n 10 --oneline` or `git diff` to locate recent changes.
3. **Find All Sibling Callers**: Grep every caller of the faulty function/module so the fix repairs the shared root cause once (Ponytail rule).
4. **Verify Hypothesis**: Inspect state/logs/network (`chrome_devtools` MCP for UI, structured logs for backend) instead of guessing.
5. **Minimal Fix + Regression Test**: Fix the root cause, add a targeted regression test, run full gate, and record any non-obvious gotcha in `MEMORY.md`.

---

## 4. Deployment & Release Workflow

### Pre-Release Checklist (Go / No-Go)
- [ ] All automated tests, typechecks, linters, and security scans pass on the release commit.
- [ ] `git status` clean; no `.env`, credentials, debug flags, or unreviewed `TODO`s.
- [ ] Database/schema migrations are backward-compatible (expand-and-contract) with verified down/rollback plan.
- [ ] Environment variables documented in `.env.example` (values never committed).
- [ ] Health endpoint (`/healthz` or equivalent) and error/latency observability verified.

### Release & Rollback Steps
1. **Build & Smoke Verify**: Produce immutable production artifact; run smoke test against staging/preview.
2. **Canary / Staged Rollout**: Deploy to staging/canary first; verify logs, error rates, and core user flow.
3. **Production Promote**: Roll out and monitor error rate, p95 latency, and health probes for 15 minutes.
4. **Immediate Rollback Trigger**: Any 5xx spike, failed health probe, auth regression, or data-integrity issue → revert to previous artifact/tag immediately, then open a root-cause postmortem in `DECISIONS.md`.
