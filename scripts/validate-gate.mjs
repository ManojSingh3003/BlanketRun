#!/usr/bin/env node
/**
 * BlanketRun production validation gate (zero external dependencies).
 * Checks governance integrity, Antigravity rule budgets, JSON configs,
 * skill frontmatter, internal markdown links, secret hygiene, and stack gates.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FULL_MODE = process.argv.includes('--full');

const REQUIRED_FILES = [
  'AGENTS.md',
  'MEMORY.md',
  'DECISIONS.md',
  'WORKFLOWS.md',
  'TEAM_PLAN.md',
  'TEAM_HANDOFF.md',
  '.editorconfig',
  '.gitignore',
  '.agents/skills.json',
  '.agents/plugins/blanketrun-mcp/plugin.json',
  '.agents/plugins/blanketrun-mcp/mcp_config.json',
  '.agents/roles/01-design-engineer.md',
  '.agents/roles/02-architecture-engineer.md',
  '.agents/roles/03-development-engineer.md',
  '.agents/roles/04-qa-security-engineer.md',
  '.agents/roles/05-deployment-engineer.md',
  '.agents/team/member1.md',
  '.agents/team/member2.md',
  '.agents/team/member3.md',
  '.agents/team/member4.md',
  'README.md',
  'references/README.md',
  'references/tools-skills-mcp-audit.md',
  'references/antigravity-customization-spec.md',
  'references/engineering-standards.md',
  'references/quality-gates-and-stack-configs.md',
  'references/aws-free-tier-architecture.md',
  '.github/workflows/ci.yml',
];

const SECRET_PATTERNS = [
  { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,}\b/ },
  { name: 'Google API Key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Generic OpenAI/Anthropic Key', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/ },
];

const IGNORE_DIRS = new Set(['.git', '.aws-sam', 'node_modules', '.venv', 'venv', 'dist', 'dist-test', 'build', 'coverage']);
const TEXT_EXTS = new Set([
  '.md', '.json', '.yml', '.yaml', '.mjs', '.js', '.ts', '.tsx', '.jsx',
  '.py', '.sh', '.ps1', '.toml', '.env', '.txt', '.css', '.html',
]);

const errors = [];
const checks = [];

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function rel(filePath) {
  return path.relative(ROOT, filePath).replaceAll('\\', '/');
}

// 1. Required scaffold files
for (const reqPath of REQUIRED_FILES) {
  if (!fs.existsSync(path.join(ROOT, reqPath))) {
    errors.push(`Missing required file: ${reqPath}`);
  }
}
checks.push(`Required files (${REQUIRED_FILES.length})`);

// 2. Antigravity AGENTS.md 24,000-byte cap
const agentsPath = path.join(ROOT, 'AGENTS.md');
if (fs.existsSync(agentsPath)) {
  const bytes = fs.statSync(agentsPath).size;
  if (bytes > 24000) {
    errors.push(`AGENTS.md exceeds Antigravity 24,000-byte limit (${bytes} bytes)`);
  }
  checks.push(`AGENTS.md size (${bytes}/24000 bytes)`);
}

// 3. JSON validation across workspace
const allFiles = walkFiles(ROOT);
const jsonFiles = allFiles.filter((f) => f.endsWith('.json'));
for (const jf of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(jf, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${rel(jf)}: ${err.message}`);
  }
}
checks.push(`JSON syntax (${jsonFiles.length} files)`);

// 4. Skills frontmatter & skills.json verification
const skillsRoot = path.join(ROOT, '.agents', 'skills');
if (fs.existsSync(skillsRoot)) {
  const skillDirs = fs.readdirSync(skillsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of skillDirs) {
    const skillMd = path.join(skillsRoot, dir.name, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      errors.push(`Skill directory missing SKILL.md: .agents/skills/${dir.name}`);
      continue;
    }
    const content = fs.readFileSync(skillMd, 'utf8');
    if (!/^---\r?\n[\s\S]*?name:\s*\S+[\s\S]*?description:\s*[\s\S]+?\r?\n---/m.test(content)) {
      errors.push(`Invalid SKILL.md frontmatter (needs name & description): ${rel(skillMd)}`);
    }
  }
  checks.push(`Workspace skills (${skillDirs.length} skills)`);
}

// 5. Internal markdown link check in governance & reference docs
const docFiles = [
  'AGENTS.md',
  'MEMORY.md',
  'DECISIONS.md',
  'WORKFLOWS.md',
  'TEAM_PLAN.md',
  'TEAM_HANDOFF.md',
  '.agents/team/member1.md',
  '.agents/team/member2.md',
  '.agents/team/member3.md',
  '.agents/team/member4.md',
  'README.md',
  'references/README.md',
]
  .map((p) => path.join(ROOT, p))
  .filter((p) => fs.existsSync(p));

const mdLinkRegex = /\[[^\]]+\]\(([^)#\s]+)(?:#[^)\s]+)?\)/g;
let linkCount = 0;
for (const doc of docFiles) {
  const text = fs.readFileSync(doc, 'utf8');
  for (const match of text.matchAll(mdLinkRegex)) {
    const target = match[1];
    if (/^(?:https?:|mailto:|file:)/i.test(target)) continue;
    linkCount += 1;
    const resolved = path.resolve(path.dirname(doc), target);
    if (!fs.existsSync(resolved)) {
      errors.push(`Broken markdown link in ${rel(doc)} -> ${target}`);
    }
  }
}
checks.push(`Internal doc links (${linkCount} checked)`);

// 6. Secret scan
let scannedSecrets = 0;
for (const file of allFiles) {
  const ext = path.extname(file);
  if (!TEXT_EXTS.has(ext) && path.basename(file) !== 'pre-commit' && path.basename(file) !== 'pre-push') continue;
  if (rel(file) === 'scripts/validate-gate.mjs') continue;
  scannedSecrets += 1;
  const content = fs.readFileSync(file, 'utf8');
  for (const pat of SECRET_PATTERNS) {
    if (pat.regex.test(content)) {
      errors.push(`Potential secret (${pat.name}) detected in ${rel(file)}`);
    }
  }
}
checks.push(`Secret scan (${scannedSecrets} files)`);

// 7. Auto-detected stack gates (runs in --full mode once app code exists)
if (FULL_MODE && process.env.BLANKETRUN_SKIP_SUBCOMMANDS !== '1') {
  const pkgPath = path.join(ROOT, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    for (const script of ['typecheck']) {
      if (pkg.scripts?.[script]) {
        try {
          execSync(`npm run ${script}`, { cwd: ROOT, stdio: 'inherit' });
          checks.push(`npm run ${script}`);
        } catch {
          errors.push(`Stack gate failed: npm run ${script}`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error('\n[BlanketRun Gate] FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`[BlanketRun Gate] PASSED (${checks.join(' | ')})`);
