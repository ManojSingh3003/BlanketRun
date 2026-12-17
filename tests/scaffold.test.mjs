import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('validate-gate.mjs --full passes cleanly', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'validate-gate.mjs'), '--full'], {
    encoding: 'utf8',
    env: { ...process.env, BLANKETRUN_SKIP_SUBCOMMANDS: '1' },
  });
  assert.match(out, /\[BlanketRun Gate\] PASSED/);
});

test('all five specialized agent role charters exist', () => {
  const rolesDir = path.join(ROOT, '.agents', 'roles');
  const files = fs.readdirSync(rolesDir).sort();
  assert.deepEqual(files, [
    '01-design-engineer.md',
    '02-architecture-engineer.md',
    '03-development-engineer.md',
    '04-qa-security-engineer.md',
    '05-deployment-engineer.md',
  ]);
});

test('AGENTS.md enforces SOLID, OWASP, WCAG, and stays within 24 KB limit', () => {
  const agentsPath = path.join(ROOT, 'AGENTS.md');
  const stat = fs.statSync(agentsPath);
  const content = fs.readFileSync(agentsPath, 'utf8');
  assert.ok(stat.size <= 24000, `AGENTS.md too large: ${stat.size}`);
  assert.match(content, /SOLID/);
  assert.match(content, /OWASP/);
  assert.match(content, /WCAG 2\.2/);
  assert.match(content, /Ponytail/i);
  assert.match(content, /RTK/);
});

test('scoped skills.json and MCP plugin config are valid', () => {
  const skillsJson = JSON.parse(fs.readFileSync(path.join(ROOT, '.agents', 'skills.json'), 'utf8'));
  assert.ok(Array.isArray(skillsJson.entries));
  assert.equal(skillsJson.entries[0]?.path, 'skills');

  const pluginJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, '.agents', 'plugins', 'blanketrun-mcp', 'plugin.json'), 'utf8'),
  );
  assert.equal(pluginJson.name, 'blanketrun-mcp');

  const mcpJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, '.agents', 'plugins', 'blanketrun-mcp', 'mcp_config.json'), 'utf8'),
  );
  assert.deepEqual(mcpJson, { mcpServers: {} });
});
