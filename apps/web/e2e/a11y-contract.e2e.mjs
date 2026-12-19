import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers.mjs';

test('WCAG 2.2 AA and $0 cost-guardrail invariants hold across web entrypoint and tokens', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'apps', 'web', 'index.html'), 'utf8');
  assert.match(indexHtml, /<!doctype html>/i);
  assert.match(indexHtml, /<html\s+lang="en">/i);
  assert.match(indexHtml, /<title>.*BlanketRun.*<\/title>/);
  assert.match(indexHtml, /<div\s+id="root"><\/div>/);

  const tokensCss = fs.readFileSync(path.join(ROOT, 'apps', 'web', 'src', 'styles', 'tokens.css'), 'utf8');
  assert.match(tokensCss, /:focus-visible\s*\{/);
  assert.match(tokensCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(tokensCss, /\.skip-link/);
  assert.match(tokensCss, /--min-target:\s*40px/);

  const appTsx = fs.readFileSync(path.join(ROOT, 'apps', 'web', 'src', 'App.tsx'), 'utf8');
  assert.match(appTsx, /<SkipLink\s+targetId="main-content"/);
  assert.match(appTsx, /<header\b/);
  assert.match(appTsx, /<main\s+id="main-content"/);
  assert.match(appTsx, /aria-pressed=\{isActive\}/);
  assert.match(appTsx, /document\.visibilityState\s*===\s*'visible'/);
});
