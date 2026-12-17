# BlanketRun — Engineering & Multi-Agent Governance (`AGENTS.md`)

> Production-grade software over messy guesses. Keep this file under 24 KB (Antigravity rule cap); store deep specs in `./references/` and role charters in `./.agents/roles/`.

## 1. Core Engineering Philosophy (Ponytail + RTK Discipline)

1. **Understand Before Editing**: Read the relevant flow end-to-end before writing code. Never patch blind.
2. **Ponytail 7-Rung Ladder** (stop at the first rung that holds):
   1. Does this need to exist? (YAGNI — skip speculative work)
   2. Already in this codebase? (Reuse existing helpers, types, patterns)
   3. Standard library handles it? (Prefer stdlib over custom code)
   4. Native platform feature covers it? (HTML5 semantics, CSS, DB constraints)
   5. Already-installed dependency covers it? (No new deps for trivial tasks)
   6. Can it be one clear line? (Keep it minimal and readable)
   7. Only then: write the smallest, boring, maintainable implementation.
   - Mark intentional shortcuts with `ponytail: <reason>; ceiling: <limit>; upgrade: <path>`.
3. **RTK / Token-Efficient Execution**:
   - Use `rtk <cmd>` when installed to compress verbose CLI output; otherwise pipe/filter (`Select-Object -First`, `--stat`, targeted test runs) and never dump giant logs or whole files into context.
   - Keep responses and diffs surgical. Never duplicate logic across files.

## 2. Architecture, SOLID & OOP Standards

- **Single Responsibility (SRP)**: One module/class/function owns one cohesive reason to change. Keep functions focused with shallow nesting and early returns.
- **Open/Closed (OCP)**: Extend behavior via composition, strategy maps, or polymorphism—not sprawling `if/elif` or `switch` chains.
- **Liskov Substitution (LSP)**: Subtypes must honor parent contracts, invariants, and error semantics without surprise exceptions or no-ops.
- **Interface Segregation (ISP)**: Prefer small, role-focused interfaces/contracts over fat god-interfaces.
- **Dependency Inversion (DIP)**: Core domain/business logic depends on abstractions/ports; infrastructure adapters (DB, HTTP, filesystem, third-party SDKs) plug in at boundaries.
- **OOP Discipline**: Prefer composition over inheritance; encapsulate mutable state; validate invariants in constructors/factories; keep domain models pure and testable without I/O.

## 3. Security Standards (OWASP Top 10 Baseline)

Never trade away security for brevity:
- **A01 Broken Access Control**: Deny by default; enforce authz on every server route/action; check object ownership (prevent IDOR).
- **A02 Cryptographic Failures**: Never hardcode secrets/keys/tokens; use CSPRNG (`crypto.randomBytes` / `secrets`); TLS in transit; strong hashing (`Argon2id` / `bcrypt` / `scrypt`).
- **A03 Injection**: Parameterized queries/ORMs only; strict schema validation at every trust boundary (API, CLI, forms, webhooks); neutralize XSS (context-aware escaping, strict CSP, no unsafe `innerHTML`).
- **A04/A05 Insecure Design & Misconfiguration**: Least privilege; explicit CORS/headers; disable debug stacks in production; fail closed on auth/policy errors.
- **A06 Vulnerable Components**: Audit dependencies (`npm audit` / `pip-audit`); pin lockfiles; minimize dependency count.
- **A07–A10 Auth, Integrity, Logging, SSRF**: Rate-limit auth endpoints; verify webhook signatures; log security events without PII/secrets; validate/allowlist outbound URLs against SSRF.

## 4. Accessibility Standards (WCAG 2.2 Level AA)

Every UI deliverable must meet WCAG 2.2 AA:
- Semantic HTML landmarks (`header`, `nav`, `main`, `footer`), proper heading hierarchy, native controls (`<button>`, `<a href>`, `<label for>`).
- Full keyboard operability (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`), visible focus rings, zero keyboard traps.
- Color contrast >= 4.5:1 (normal text) and >= 3:1 (large text / UI components); never rely on color alone.
- Accessible names/roles/states (`aria-live` for dynamic updates, `aria-describedby` for form errors), `prefers-reduced-motion` support, minimum 24x24 CSS px target sizes.

## 5. Production Readiness & Quality Gates

No task is "done" until all applicable gates pass:
1. **Type Checking**: Strict mode enabled (e.g., `tsc --noEmit`, `mypy` / `pyright`).
2. **Linting & Formatting**: Zero errors/warnings in CI (`eslint`, `ruff`, `.editorconfig`).
3. **Automated Tests**: Unit + integration + critical E2E/a11y smoke tests passing; bug fixes include a regression test.
4. **Security & Secret Scan**: Zero secrets in repo/diffs; dependency audit clean; `node scripts/validate-gate.mjs --full` passes.
5. **Observability & Resilience**: Structured logs (no secrets), correlation/request IDs, explicit timeouts/retries on external I/O, health checks, and documented rollback path.

## 6. Five Specialized Agent Roles & Collaboration Rules

Every feature or change flows through five explicit roles (charters in `./.agents/roles/`):

| # | Role | Primary Ownership | Required Output / Gate | Charter |
|---|---|---|---|---|
| 1 | **Design Engineer** | UX flows, design tokens, responsive layout, WCAG 2.2 AA | Design spec / UI contract + a11y checklist | [01-design-engineer.md](./.agents/roles/01-design-engineer.md) |
| 2 | **Architecture Engineer** | System boundaries, SOLID/OOP design, data/API contracts, threat model, ADRs | Architecture note + ADR in `DECISIONS.md` | [02-architecture-engineer.md](./.agents/roles/02-architecture-engineer.md) |
| 3 | **Development Engineer** | Minimal, clean implementation (Ponytail + SOLID), strict types, unit tests | Working diff + unit tests + `ponytail:` debt tags | [03-development-engineer.md](./.agents/roles/03-development-engineer.md) |
| 4 | **QA & Security Engineer** | Edge cases, integration/E2E tests, OWASP checks, WCAG audit, `ponytail-review` | Test report + security/a11y sign-off | [04-qa-security-engineer.md](./.agents/roles/04-qa-security-engineer.md) |
| 5 | **Deployment & SRE Engineer** | CI/CD, build verification, env/secrets config, monitoring, release & rollback | Release checklist + verified green pipeline | [05-deployment-engineer.md](./.agents/roles/05-deployment-engineer.md) |

### Collaboration & Handoff Protocol
1. **Sequential Gate Order**: `Design → Architecture → Development → QA & Security → Deployment`. Small bugfixes may fast-track `Architecture (1-line check) → Development → QA`, but **never skip QA & Security**.
2. **Handoff Contract**: Each role hands off (a) Scope & acceptance criteria, (b) Files/artifacts touched, (c) Verified checks run, and (d) Open risks/assumptions.
3. **Subagent Isolation**: When delegating via `invoke_subagent`, assign the specific role charter from `./.agents/roles/`, specify exact owned paths, and require evidence-based completion (never claim tests pass unless actually executed).
4. **Conflict Resolution**: Security (OWASP) and Accessibility (WCAG AA) beat aesthetic preference or Ponytail brevity. Architecture ADRs (`DECISIONS.md`) govern cross-module boundaries.
5. **Memory & Decision Sync**: Record every significant architectural choice or iteration in `DECISIONS.md`, and every durable project fact or gotcha in `MEMORY.md`.

## 7. Workspace Navigation

- Persistent context & facts: [MEMORY.md](./MEMORY.md)
- Technical decisions & iteration cycles: [DECISIONS.md](./DECISIONS.md)
- Execution pipelines (Dev, Test, Debug, Deploy): [WORKFLOWS.md](./WORKFLOWS.md)
- Team-of-4 pathway, ownership & glossary: [TEAM_PLAN.md](./TEAM_PLAN.md)
- Cross-team audit & change requests: [TEAM_HANDOFF.md](./TEAM_HANDOFF.md)
- Verified technical references & audits: [references/README.md](./references/README.md)
- Scoped skills & MCP config: [.agents/skills.json](./.agents/skills.json) | [.agents/plugins/blanketrun-mcp/plugin.json](./.agents/plugins/blanketrun-mcp/plugin.json)

## 8. Team-of-4 Collaboration & Strict File Ownership (Mandatory)

This repository is shared across 4 teammates (`member1`, `member2`, `member3`, `member4`). Every AI agent session MUST enforce these rules:

1. **Identify Who Is Working**: At the start of a session (or before guiding/editing), confirm which teammate (`member1`–`member4`) is operating, read their playbook ([member1](./.agents/team/member1.md) | [member2](./.agents/team/member2.md) | [member3](./.agents/team/member3.md) | [member4](./.agents/team/member4.md)), and align guidance to the active stage in [TEAM_PLAN.md](./TEAM_PLAN.md).
2. **Strict File Ownership (Zero Cross-Editing)**: NEVER edit, refactor, or audit-modify files outside the active member's owned paths in `TEAM_PLAN.md`. If a change or audit is needed in another member's files, **stop and log a full-context request in [TEAM_HANDOFF.md](./TEAM_HANDOFF.md)** for that owner to handle.
3. **Documentation First**: Keeping `MEMORY.md`, `DECISIONS.md`, `TEAM_PLAN.md`, `TEAM_HANDOFF.md`, and `./references/` accurate is top priority whenever architecture, contracts, or decisions evolve.
4. **Conflict Check After Every Change**: Run `node scripts/check-conflicts.mjs --role <member>` after edits to catch merge conflicts, ownership violations, secret leaks, or broken gates.
5. **Mandatory GitHub Push Reminder on Completion**: Whenever a teammate states a task or slice is done, **always remind them** to:
   - Run `node scripts/check-conflicts.mjs --role <member>`
   - Rebase onto latest `main` (`git fetch origin; git rebase origin/main` for owner `member1`, or `git fetch upstream; git rebase upstream/main` for forked teammates `member2`–`member4`)
   - Commit, push their branch to GitHub (`git push -u origin feat/m<N>-<task>`), open/update their Pull Request into `ManojSingh3003/BlanketRun:main`, and update `TEAM_HANDOFF.md` if closing a request.

