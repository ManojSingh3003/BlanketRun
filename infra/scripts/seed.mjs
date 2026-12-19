#!/usr/bin/env node
/**
 * Seeds BlanketRunTable with initial CollectionPoints, StockBundles, ShelterRequests,
 * and baseline LedgerEvent using Member 1's DynamoDbStockRepository.resetDemoState().
 *
 * Usage:
 *   BLANKETRUN_TABLE=BlanketRunTable node infra/scripts/seed.mjs
 *   node infra/scripts/seed.mjs --table BlanketRunTable
 *   node infra/scripts/seed.mjs --api-url https://<lambda-function-url>
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

const apiUrl = getArg('--api-url') ?? process.env.API_URL;
const tableName = getArg('--table') ?? process.env.BLANKETRUN_TABLE ?? 'BlanketRunTable';

async function seedViaHttp(baseUrl) {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol for --api-url: ${parsed.protocol}`);
  }
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/demo/reset`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'x-actor-role': 'COORDINATOR' },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Seed HTTP call failed (${res.status}): ${body}`);
  }
  const snapshot = await res.json();
  printSummary(`HTTP (${endpoint})`, snapshot);
}

async function seedDirectDynamo(targetTable) {
  if (!/^[A-Za-z0-9_.-]{3,255}$/.test(targetTable)) {
    throw new Error(`Invalid DynamoDB table name: "${targetTable}"`);
  }

  const repoPath = path.join(ROOT, 'services', 'api', 'dist', 'store', 'dynamoDbStore.js');
  if (!fs.existsSync(repoPath)) {
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(npmBin, ['--workspace=@blanketrun/shared', 'run', 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    execFileSync(npmBin, ['--workspace=@blanketrun/api', 'run', 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
  }

  const { DynamoDbStockRepository } = await import(pathToFileURL(repoPath).href);
  const repo = new DynamoDbStockRepository(targetTable);
  await repo.resetDemoState();
  const snapshot = await repo.getSnapshot();
  printSummary(`DynamoDB (${targetTable})`, snapshot);
}

function printSummary(target, snapshot) {
  console.log(
    `[BlanketRun Seed] Seeded ${target}: ` +
      `${snapshot.collectionPoints.length} collectionPoints, ` +
      `${snapshot.bundles.length} bundles, ` +
      `${snapshot.shelterRequests.length} shelterRequests, ` +
      `${snapshot.ledger.length} ledger event(s).`,
  );
}

try {
  if (apiUrl) {
    await seedViaHttp(apiUrl);
  } else {
    await seedDirectDynamo(tableName);
  }
} catch (err) {
  console.error('[BlanketRun Seed] FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
}
