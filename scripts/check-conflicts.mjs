#!/usr/bin/env node
/**
 * BlanketRun post-change conflict, ownership & contract verification script.
 * Run after every edit: `npm run check:conflicts`
 * Optional role check: `node scripts/check-conflicts.mjs --role member1`
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAGED_ONLY = process.argv.includes('--staged');
const roleArgIdx = process.argv.indexOf('--role');
const ROLE = roleArgIdx !== -1 ? process.argv[roleArgIdx + 1] : null;

const ROLE_OWNED_PREFIXES = {
  member1: ['services/api/', 'packages/shared/', 'package.json', 'package-lock.json', 'tsconfig.base.json'],
  member2: [
    'apps/web/package.json',
    'apps/web/index.html',
    'apps/web/vite.config.ts',
    'apps/web/tsconfig.json',
    'apps/web/src/main.tsx',
    'apps/web/src/vite-env.d.ts',
    'apps/web/src/styles/',
    'apps/web/src/components/ui/',
    'apps/web/src/features/inventory/',
    'apps/web/src/features/shelters/',
    'apps/web/src/features/map/',
    'apps/web/src/App.tsx',
    'apps/web/src/lib/',
  ],
  member3: ['apps/web/src/features/claims/', 'apps/web/src/features/reroute/', 'apps/web/src/features/ledger/', 'apps/web/src/features/race-demo/'],
  member4: ['infra/', 'amplify.yml', 'apps/web/e2e/', 'README.md', 'scripts/'],
};

const IGNORE_DIRS = new Set(['.git', '.aws-sam', 'node_modules', 'dist', 'dist-test', 'build', 'coverage']);
const CONFLICT_MARKER_REGEX = /^(?:<{7}(?: |\r?\n)|={7}\r?\n|>{7} )/m;

const errors = [];
const warnings = [];

function runGit(cmd) {
  return execSync(`git ${cmd}`, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

// 1. Check git unmerged files
try {
  const unmerged = runGit('ls-files -u');
  if (unmerged) {
    errors.push(`Unmerged git index entries detected:\n${unmerged}`);
  }
} catch {
  warnings.push('Unable to query git index (not initialized or no commits yet).');
}

// 2. Scan workspace files for leftover Git merge conflict markers
for (const file of walkFiles(ROOT)) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/');
  if (rel === 'scripts/check-conflicts.mjs' || rel === 'TEAM_PLAN.md') continue;
  const ext = path.extname(file);
  if (!['.ts', '.tsx', '.js', '.mjs', '.json', '.md', '.yml', '.yaml', '.css', '.html'].includes(ext)) continue;
  const content = fs.readFileSync(file, 'utf8');
  if (CONFLICT_MARKER_REGEX.test(content)) {
    errors.push(`Git merge conflict marker found in ${rel}`);
  }
}

// 3. Gather locally modified/staged files for ownership & remote overlap checks
let changedFiles = [];
try {
  const diffCmd = STAGED_ONLY ? 'diff --cached --name-only' : 'status --porcelain -uall';
  const raw = runGit(diffCmd);
  if (raw) {
    changedFiles = raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => (STAGED_ONLY ? line.trim() : line.slice(3).trim().replace(/^.* -> /, '')))
      .map((p) => p.replaceAll('\\', '/'));
  }
} catch {
  // Ignore when repo has no commits yet
}

const SHARED_TEAM_DOCS = new Set(['TEAM_HANDOFF.md', 'MEMORY.md', 'DECISIONS.md']);

// 4. Strict role ownership boundary check
if (ROLE) {
  const allowed = ROLE_OWNED_PREFIXES[ROLE];
  if (!allowed) {
    errors.push(`Unknown --role "${ROLE}". Expected one of: ${Object.keys(ROLE_OWNED_PREFIXES).join(', ')}`);
  } else {
    for (const file of changedFiles) {
      if (SHARED_TEAM_DOCS.has(file)) {
        warnings.push(`Shared doc updated (${file}) — rebase onto origin/main before pushing.`);
        continue;
      }
      const ok = allowed.some((prefix) => file === prefix || file.startsWith(prefix));
      if (!ok) {
        errors.push(
          `Ownership violation: Role "${ROLE}" cannot modify "${file}". Log a request in TEAM_HANDOFF.md for the owner instead.`,
        );
      }
    }
  }
} else if (changedFiles.some((f) => f.startsWith('packages/shared/'))) {
  warnings.push('Shared contract modified (packages/shared/). Member 1 must notify Members 2, 3, 4 immediately.');
}

// 5. Remote upstream overlap check (using merge-base so stacked branches avoid false positives)
try {
  const remotes = new Set(runGit('remote').split(/\r?\n/).filter(Boolean));
  const targetRefs = ['origin', 'upstream']
    .filter((r) => remotes.has(r))
    .map((r) => `${r}/main`);

  for (const targetRef of targetRefs) {
    try {
      const base = runGit(`merge-base HEAD ${targetRef}`);
      const upstreamChanged = runGit(`diff --name-only ${base} ${targetRef}`);
      if (upstreamChanged) {
        const upstreamSet = new Set(upstreamChanged.split(/\r?\n/).filter(Boolean));
        const overlaps = changedFiles.filter((f) => upstreamSet.has(f));
        if (overlaps.length > 0) {
          errors.push(`Potential merge conflict with ${targetRef} on: ${overlaps.join(', ')}. Rebase/pull ${targetRef} first.`);
        }
      }
    } catch {
      // Remote ref not fetched or no common ancestor yet
    }
  }
} catch {
  // No remote configured yet
}

// 6. Run governance & security gate
try {
  execSync(`node scripts/validate-gate.mjs ${STAGED_ONLY ? '--staged' : '--full'}`, { cwd: ROOT, stdio: 'inherit' });
} catch {
  errors.push('validate-gate.mjs failed.');
}

if (warnings.length > 0) {
  console.warn('\n[BlanketRun Conflict Check] WARNINGS:');
  for (const w of warnings) console.warn(`  ! ${w}`);
}

if (errors.length > 0) {
  console.error('\n[BlanketRun Conflict Check] FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`[BlanketRun Conflict Check] CLEAN (${changedFiles.length} local changed file(s) checked, 0 conflicts)`);
