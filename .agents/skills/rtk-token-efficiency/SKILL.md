---
name: rtk-token-efficiency
description: >-
  Enforces RTK (Rust Token Killer) and token-efficient CLI/context workflows.
  Use when running terminal commands, git diffs, test runners, or log inspections
  to minimize token burn without losing critical error or security details.
---

# RTK & Token-Efficient Execution Skill

## Purpose
Prevent context-window bloat from noisy CLI output (`git diff`, `npm test`, `pytest`, directory scans, build logs) while preserving 100% of actionable diagnostics.

## Execution Rules

1. **Prefer `rtk` When Installed**:
   - Check availability once: `Get-Command rtk -ErrorAction SilentlyContinue`.
   - When `rtk` is available on `PATH`, prefix noisy read/status/test commands:
     - `rtk git status` / `rtk git diff` / `rtk git log -n 10`
     - `rtk test` / `rtk lint` / `rtk err`
2. **Zero-Install PowerShell / CLI Pruning (Default Fallback)**:
   - When `rtk` is not installed yet, enforce equivalent signal-only output:
     - Git: `git status -sb`, `git diff --stat`, `git log -n 10 --oneline`
     - Search: `rg -n` / `Select-String` with targeted paths (never dump `node_modules`, `.venv`, or `dist`)
     - Reads: read targeted line ranges (`StartLine`/`EndLine` <= 150 lines) instead of entire large files
     - Tests/Builds: run targeted test files during iteration; run full suite once at gate time and summarize failures only
3. **Never Prune Safety-Critical Signals**:
   - Never truncate stack traces of failing assertions, security/SAST findings, or policy/permission errors.
   - Keep `AGENTS.md`, `MEMORY.md`, and `DECISIONS.md` concise so always-on rules stay well within Antigravity's 24 KB / 20k-token budget.
