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

### HANDOFF-001 · Use `git merge-base` in `scripts/check-conflicts.mjs` for Stacked Branches
- **From**: Member 1 (`member1`, Backend Lead)
- **To**: Member 4 (`member4`, Repo Scripts Owner)
- **Target File(s)**: `scripts/check-conflicts.mjs`
- **Status**: `OPEN`
- **Full Context & Problem**:
  Currently line 108 runs `git diff --name-only HEAD..origin/main`. When a teammate creates a stacked branch off an unmerged feature branch (e.g., `feat/m1-api-core` branched from `feat/m1-shared-contracts` while `package-lock.json` is not yet in `origin/main`), `HEAD..origin/main` flags files created in the parent branch as a false-positive upstream conflict.
- **Requested Change / Exact Contract**:
  Compute `const base = runGit('merge-base HEAD origin/main');` and diff `diff --name-only ${base} origin/main` so only files actually changed on `origin/main` since branching are flagged.
- **Acceptance Check**:
  `node scripts/check-conflicts.mjs --role member1` passes on a stacked branch without false-positive overlap errors.

---

## Completed Requests Archive

_Completed handoffs will be moved or marked `DONE` here with commit references._
