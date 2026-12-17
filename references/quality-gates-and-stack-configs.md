# BlanketRun — Quality Gates, Stack Tooling & RTK Reference

## 1. Active Day-Zero Gates (Runnable Immediately)

Verified on local `Node.js v22.20.0` + `Git 2.49.0`:
- **Scaffold, Config, Link & Secret Gate**:
  `node scripts/validate-gate.mjs --full`
- **Automated Test Suite**:
  `node --test tests/*.test.mjs`
- **Git Hooks** (auto-configured via `git config core.hooksPath .githooks`):
  - `.githooks/pre-commit`: runs `node scripts/validate-gate.mjs --staged`
  - `.githooks/pre-push`: runs `node scripts/validate-gate.mjs --full` and `node --test tests/*.test.mjs`

## 2. Stack Activation Matrix (Applied When App Code Is Added)

`scripts/validate-gate.mjs` and `.github/workflows/ci.yml` auto-detect the application stack once initialized:

| Gate | Node.js / TypeScript Stack | Python Stack |
|---|---|---|
| **Type Checking** | `npx tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) | `mypy .` or `pyright` (strict mode) |
| **Lint & Format** | `npx eslint .` (`@typescript-eslint` + `eslint-plugin-jsx-a11y`) + Prettier | `ruff check .` + `ruff format --check .` |
| **Unit / Integration Tests** | `node --test` or `vitest run` / `jest` | `pytest -q` |
| **E2E & Accessibility** | Playwright + `@axe-core/playwright` + `chrome_devtools` Lighthouse | Playwright + Axe / API contract tests |
| **Security & Deps** | `npm audit --audit-level=high` + secret scan | `pip-audit` + `bandit -r src/` + secret scan |

## 3. RTK (Rust Token Killer) Reference

When `rtk` is installed on `PATH`, use it as a transparent CLI filter to compress verbose command outputs before they enter LLM context:
- `rtk git status` / `rtk git diff` / `rtk git log`
- `rtk test` / `rtk lint`

When `rtk` is **not** installed (current environment audit):
- Follow `.agents/skills/rtk-token-efficiency/SKILL.md`: use `git status -sb`, `git diff --stat`, `Select-Object -First`, targeted `rg -n`, and scoped `read_file` line ranges.
