# BlanketRun — Cross-Team Interaction & Audit Request Log (`TEAM_HANDOFF.md`)

> **Strict Ownership Rule**: Never edit or audit-modify another teammate's owned files directly. Whenever you need a change, API field, UI hook, infra env var, or code audit inside someone else's files, log a request here with **full context** so the owning member can execute it cleanly on their branch.

---

## How to Use This File

1. **Before writing**: Pull latest `main` (`git fetch origin; git rebase origin/main`) so you don't collide on this file.
2. **Add an entry** under `Active Requests` using the template below (`HANDOFF-XXX`).
3. **Owner fulfills it** on their branch, runs `node scripts/check-conflicts.mjs --role <their-role>`, pushes to GitHub, and moves the status to `DONE (commit/PR)`.

### Entry Template

```markdown
### HANDOFF-XXX · [SHORT TITLE]
- **From**: Member <N> (<Role>)
- **To**: Member <M> (<Owner Role>)
- **Target File(s)**: `<exact path(s)>`
- **Status**: `OPEN` | `IN_PROGRESS` | `DONE (<branch/commit>)`
- **Full Context & Problem**:
  <Why this is needed, exact scenario, error/behavior observed>
- **Requested Change / Exact Contract**:
  <Exact fields, types, route, props, or audit checks needed>
- **Acceptance Check**:
  <How the requester & owner verify it works>
```

---

## Active Requests

_No open cross-team requests yet. Ready for Stage 1 contract lock._

---

## Completed Requests Archive

_Completed handoffs will be moved or marked `DONE` here with commit references._
