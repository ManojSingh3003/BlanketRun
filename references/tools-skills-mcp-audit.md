# BlanketRun — Tools, Skills & MCP Audit (Verified 2026-12-17)

## 1. Local CLI Toolchain Audit

| Binary | Status | Verified Path / Version | Role in BlanketRun |
|---|---|---|---|
| `git` | Installed | `C:\Program Files\Git\cmd\git.exe` (`2.49.0.windows.1`) | VCS, `.githooks` enforcement |
| `node` | Installed | `C:\Program Files\nodejs\node.exe` (`v22.20.0`) | Runtime, `node --test`, `scripts/validate-gate.mjs` |
| `npm` / `npx` | Installed | `C:\Program Files\nodejs\npm.ps1` (`11.12.1`) | Package management & MCP stdio runners |
| `python` | Installed | `C:\Users\manbe\AppData\Local\Programs\Python\Python311\python.exe` (`3.11.0`) | Python runtime if backend/ML scripts use Python |
| `pnpm`, `uv`, `gh` | Not installed | — | Install only if chosen stack requires them |
| `ruff`, `eslint`, `pytest` | Not installed globally | — | Install locally per project (`devDependencies` / `.venv`) |
| `rtk` | Not installed | — | See Section 4 for RTK status & workspace skill fallback |

## 2. Antigravity Built-in Skills (`~/.gemini/antigravity/builtin/skills`)

Inspected 20 built-in skills available to Antigravity sessions:
- **Customization & Packaging**: `agy-customizations`, `plugin`, `mcp-app-development`, `migrate-agent-settings`, `migrate-workflows`
- **Orchestration & Subagents**: `run-workflow`, `native_swarm`, `native_swarm_coordination`, `native_swarm_sizing`, `swarm_monitor`, `swarm_narrator`, `swarm_pane`
- **Platform & Automation**: `antigravity_guide`, `automation`, `conversations`, `permissioned-github`
- **UI & Deliverables**: `generative_ui`, `theme`, `ui-plugin-navigation`, `document_deliverables` (in `builtin/contrib/skills`)

## 3. Global CLI Skills Library (`~/.gemini/antigravity-cli/skills` — 1,586 Skills)

Audited 1,586 installed skills in `C:\Users\manbe\.gemini\antigravity-cli\skills`. High-value matches mapped to BlanketRun's 5 roles:
- **Design Engineer**: `design-taste-frontend`, `frontend-design`, `ui-a11y`, `ui-tokens`, `wcag-audit-patterns`, `fixing-accessibility`, `accessibility-compliance-accessibility-audit`, `tailwind-design-system`, `radix-ui-design-system`
- **Architecture Engineer**: `architecture`, `architecture-patterns`, `architecture-decision-records`, `c4-architecture-c4-architecture`, `domain-driven-design`, `api-design-principles`, `database-architect`, `monorepo-architect`, `senior-architect`
- **Development Engineer**: `cc-skill-coding-standards`, `cc-skill-backend-patterns`, `cc-skill-frontend-patterns`, `zod-validation-expert`, `lint-and-validate`, `test-driven-development`
- **QA & Security Engineer**: `security-audit`, `security-auditor`, `backend-security-coder`, `frontend-security-coder`, `api-security-best-practices`, `security-scanning-security-sast`, `security-scanning-security-dependencies`, `e2e-testing-patterns`, `webapp-testing`, `production-code-audit`, `codebase-audit-pre-push`
- **Deployment & SRE Engineer**: `deployment-engineer`, `deployment-pipeline-design`, `deployment-procedures`, `deployment-validation-config-validate`, `devops-deploy`, `container-security-hardening`
- **Token & Context Efficiency**: `recursive-context-pruning-token-budgeting`, `cc-skill-strategic-compact`, `tokenwise`

## 4. Workspace-Configured Skills (`.agents/skills/`)

Configured inside `BlanketRun/.agents/skills/` and indexed by `.agents/skills.json`:
1. `ponytail` (v4.8.3 sourced from user's verified local copy) — 7-rung minimalism ladder
2. `ponytail-review` — Diff over-engineering review
3. `ponytail-audit` — Whole-repo bloat audit
4. `ponytail-debt` — Harvest `ponytail:` debt comments
5. `ponytail-gain` — Benchmark scoreboard
6. `ponytail-help` — Quick reference
7. `design-a11y-engineering` — Anti-slop UI + WCAG 2.2 AA gate
8. `rtk-token-efficiency` — RTK + CLI output compression rules
9. `production-readiness-gates` — SOLID, OWASP, a11y, lint/type/test/security gate

### RTK (Rust Token Killer) Audit & Setup Note
- **Current Status**: `rtk` binary is **not installed** on PATH, `.cargo/bin`, `WinGet`, `Program Files`, or `antigravity-cli/skills`.
- **Immediate Coverage**: `.agents/skills/rtk-token-efficiency/SKILL.md` enforces signal-only git/test/search flags (`git diff --stat`, targeted `rg`, scoped `read_file` line ranges) with zero extra binaries.
- **Optional Binary Install** (when online, outside sandbox): install via `cargo install rtk` or official release binary if Rust/Cargo is added, then prefix noisy terminal commands with `rtk`.

## 5. MCP Servers Audit

| MCP Server | Scope | Status | Purpose |
|---|---|---|---|
| `chrome_devtools` | Global Antigravity runtime (`~/.gemini/antigravity/mcp/chrome_devtools`) | **Active** (37 tools) | Live browser automation, DOM/CSS inspection, Lighthouse audits, console/network diagnostics |
| Global `mcp_config.json` | `~/.gemini/config/mcp_config.json` | Empty (0 bytes) | No conflicting global custom MCP servers |
| `blanketrun-mcp` | Workspace plugin (`.agents/plugins/blanketrun-mcp/`) | **Configured** (`mcpServers: {}`) | Scoped project MCP container; `mcp_config.example.json` provides templates for `ponytail`, `context7` (Streamable HTTP), and `github` (Stdio) |
| `ponytail-mcp` | Local in sibling `AssurePay` (`v4.8.3`, Node stdio) | Available if copied & `npm install` run | Exposes `ponytail` prompt and `ponytail_instructions` tool; optional since `AGENTS.md` + `.agents/skills/ponytail/` already load natively in Antigravity |
