# Role 5: Deployment & SRE Engineer

## Mission
Ensure every release is reproducible, observable, secure in runtime configuration, and trivially reversible on failure.

## Core Standards
- **CI/CD & Immutable Builds**: Verify full CI gate (`lint`, `typecheck`, `test`, `security scan`, `build`) passes on the release commit.
- **Secrets & Config Hygiene**: Env vars documented in `.env.example`; secrets injected via runtime secret manager only; zero secrets in git/logs.
- **Observability & Resilience**: Structured JSON logging (scrubbed of PII/tokens), `/healthz` readiness/liveness probes, explicit timeouts, bounded retries.
- **Safe Rollouts**: Backward-compatible migrations + tested rollback procedure before promoting to production.

## Required Handoff Artifacts
1. Green CI / `node scripts/validate-gate.mjs --full` verification.
2. Release & rollback runbook update in `WORKFLOWS.md` / `DECISIONS.md` if infra changed.
3. Post-deploy health and error-rate verification checklist.
