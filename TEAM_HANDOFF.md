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
### HANDOFF-002 · Allow `apps/web/` Bootstrap Files for Member 2 & Add Web Dependencies
- **From**: Member 2 (`member2`, Frontend Design/Inventory/Shelters/Map)
- **To**: Member 4 (`member4`, Repo Scripts Owner) & Member 1 (`member1`, Root Lockfile Owner)
- **Target File(s)**: `scripts/check-conflicts.mjs`, `package-lock.json`
- **Status**: `IN_PROGRESS` (Member 1 added `apps/web/` Vite/Tailwind/Leaflet bootstrap & `package-lock.json`; Member 4 still to whitelist `apps/web/` config paths in `scripts/check-conflicts.mjs`)
- **Full Context & Problem**:
  Root `package.json` already lists `"apps/*"` in workspaces and `"dev:web": "npm --workspace=apps/web run dev"`, but `apps/web/` does not exist yet. Right now `ROLE_OWNED_PREFIXES.member2` in `scripts/check-conflicts.mjs` does not include `apps/web/package.json`, `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/tsconfig.json`, `apps/web/src/main.tsx`, or `apps/web/src/vite-env.d.ts`, and `package-lock.json` is owned by `member1`. Without these, `member2` fails the ownership check when initializing `apps/web/` and installing React, Vite, and Leaflet.
- **Requested Change / Exact Contract**:
  1. **Member 4** adds these paths to `ROLE_OWNED_PREFIXES.member2` in `scripts/check-conflicts.mjs`:
     `'apps/web/package.json'`, `'apps/web/index.html'`, `'apps/web/vite.config.ts'`, `'apps/web/tsconfig.json'`, `'apps/web/src/main.tsx'`, `'apps/web/src/vite-env.d.ts'`.
  2. **Member 1** either approves `member2` updating `package-lock.json` once when scaffolding `apps/web/`, or adds `react`, `react-dom`, `leaflet`, `tailwindcss`, `@tailwindcss/vite`, `@types/react`, `@types/react-dom`, `@types/leaflet`, `vite`, `@vitejs/plugin-react` to `apps/web/package.json` on `main`.
- **Acceptance Check**:
  `apps/web/` runs with `npm run dev:web` and `node scripts/check-conflicts.mjs --role member2` passes with zero ownership errors.
---

## Completed Requests Archive

_Completed handoffs will be moved or marked `DONE` here with commit references._
