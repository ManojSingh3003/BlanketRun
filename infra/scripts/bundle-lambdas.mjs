#!/usr/bin/env node
/**
 * Bundles services/api Lambda entrypoints (HTTP API + DynamoDB Stream handler)
 * into standalone ESM files under infra/build/{api,stream} for `sam build`.
 * Run from repo root: `node infra/scripts/bundle-lambdas.mjs`
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const INFRA_BUILD = path.join(ROOT, 'infra', 'build');
const ESBUILD_JS = path.join(ROOT, 'node_modules', 'esbuild', 'bin', 'esbuild');

const LAMBDA_TARGETS = [
  {
    name: 'api',
    entry: path.join(ROOT, 'services', 'api', 'src', 'handlers', 'lambda.ts'),
    outDir: path.join(INFRA_BUILD, 'api'),
  },
  {
    name: 'stream',
    entry: path.join(ROOT, 'services', 'api', 'src', 'handlers', 'stream.ts'),
    outDir: path.join(INFRA_BUILD, 'stream'),
  },
];

if (!fs.existsSync(ESBUILD_JS)) {
  console.error(
    '[bundle-lambdas] Missing esbuild binary. Run `npm ci` at the repository root first.',
  );
  process.exit(1);
}

// Ensure workspace package @blanketrun/shared has compiled dist/index.js for esbuild resolution.
execFileSync('npm', ['--workspace=@blanketrun/shared', 'run', 'build'], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const esmCreateRequireBanner =
  "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);";

for (const target of LAMBDA_TARGETS) {
  fs.rmSync(target.outDir, { recursive: true, force: true });
  fs.mkdirSync(target.outDir, { recursive: true });

  const outFile = path.join(target.outDir, 'index.mjs');
  execFileSync(
    process.execPath,
    [
      ESBUILD_JS,
      target.entry,
      '--bundle',
      '--platform=node',
      '--target=node22',
      '--format=esm',
      '--minify',
      '--external:@aws-sdk/*',
      `--banner:js=${esmCreateRequireBanner}`,
      `--outfile=${outFile}`,
    ],
    { cwd: ROOT, stdio: 'inherit' },
  );

  fs.writeFileSync(
    path.join(target.outDir, 'package.json'),
    JSON.stringify({ name: `blanketrun-${target.name}`, private: true, type: 'module' }, null, 2) + '\n',
    'utf8',
  );

  const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`[bundle-lambdas] Built ${target.name} -> ${path.relative(ROOT, outFile)} (${sizeKb} KB)`);
}
