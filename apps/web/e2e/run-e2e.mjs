#!/usr/bin/env node
/**
 * BlanketRun E2E & Accessibility Smoke Runner.
 *
 * Modes:
 *   - Offline/local full E2E (after `npm ci && npm run build`):
 *       node apps/web/e2e/run-e2e.mjs
 *   - Live AWS verification (Amplify + Lambda Function URL):
 *       E2E_API_URL=https://... E2E_WEB_URL=https://... node apps/web/e2e/run-e2e.mjs
 *   - Static WCAG/cost-contract check only (no build required):
 *       node --test apps/web/e2e/a11y-contract.e2e.mjs
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEST_FILES = [
  path.join(E2E_DIR, 'a11y-contract.e2e.mjs'),
  path.join(E2E_DIR, 'api-hard-parts.e2e.mjs'),
  path.join(E2E_DIR, 'web-smoke.e2e.mjs'),
];

execFileSync(process.execPath, ['--test', ...TEST_FILES], { stdio: 'inherit' });
