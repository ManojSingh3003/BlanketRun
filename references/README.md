# BlanketRun — Verified Technical References (`./references/`)

> Only **verified** facts, inspected local tool/skill audits, and official specification summaries belong in `./references/`. Do not store unverified guesses or speculative APIs here.

## Index

| Document | Scope |
|---|---|
| [tools-skills-mcp-audit.md](./tools-skills-mcp-audit.md) | Complete audit of local CLI binaries, Antigravity built-in skills, 1,586 global CLI skills, Ponytail, RTK, and MCP servers |
| [antigravity-customization-spec.md](./antigravity-customization-spec.md) | Verified Antigravity rules budget, `.agents/skills.json`, plugins, `mcp_config.json`, and `hooks.json` specs |
| [engineering-standards.md](./engineering-standards.md) | SOLID, OOP, Ponytail ladder, OWASP Top 10, WCAG 2.2 AA, and Production Readiness standards |
| [quality-gates-and-stack-configs.md](./quality-gates-and-stack-configs.md) | Automated testing, linting, type checking, SAST/secret scanning, and RTK command compression configs |
| [aws-free-tier-architecture.md](./aws-free-tier-architecture.md) | Verified \$0 AWS Free Tier architecture (`Amplify` + `Lambda` + `DynamoDB`), single-table keys, and cost guardrails |

## Maintenance Policy

- When BlanketRun adopts a framework or service (e.g., Next.js, FastAPI, PostgreSQL, Auth0/Supabase), add a verified spec file here and link it in this index.
- Record the reason for choosing that technology in [DECISIONS.md](../DECISIONS.md).
