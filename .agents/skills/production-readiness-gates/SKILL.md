---
name: production-readiness-gates
description: >-
  Enforces SOLID, OOP, OWASP Top 10, WCAG 2.2 AA accessibility, automated tests,
  linting, type checking, and security gates before marking any BlanketRun task done.
---

# Production Readiness & Quality Gates Skill

## Mandatory Verification Sequence

Before reporting any feature, refactor, or fix as complete:

1. **Design & Accessibility (WCAG 2.2 AA)**:
   - Semantic HTML landmarks, keyboard operability (`Tab`/`Enter`/`Space`/`Escape`), visible focus states, >= 4.5:1 text contrast, `prefers-reduced-motion`, accessible labels/errors.
2. **Architecture & OOP / SOLID Check**:
   - Single responsibility per module/class; dependencies inverted at I/O boundaries; no duplicated business logic; Ponytail ladder applied (no speculative abstractions).
3. **Type Check & Lint**:
   - Strict type checking (`tsc --noEmit` / `mypy` / `pyright`) and linter (`eslint` / `ruff`) pass with zero errors.
4. **Automated Tests**:
   - Unit + integration tests pass (`node --test tests/*.test.mjs` + stack runner). Bug fixes include a regression test.
5. **Security & Repo Gate (OWASP Top 10)**:
   - Run `node scripts/validate-gate.mjs --full` (JSON/config integrity, `AGENTS.md` size cap, link check, secret scan, and stack audits).
   - Verify input validation at trust boundaries, parameterized queries, authz checks, and zero hardcoded secrets.
