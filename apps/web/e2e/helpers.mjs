import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to allocate ephemeral port')));
        return;
      }
      const { port } = addr;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHttpOk(url, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

function ensureBuilt(targetArtifact, workspaceNames) {
  if (fs.existsSync(targetArtifact)) return;
  if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
    throw new Error(
      `Missing ${path.relative(ROOT, targetArtifact)} and node_modules. Run \`npm ci && npm run build\` first.`,
    );
  }
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  for (const ws of workspaceNames) {
    execFileSync(npmBin, [`--workspace=${ws}`, 'run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }
}

export async function startApiTarget() {
  const remoteUrl = process.env.E2E_API_URL?.trim();
  if (remoteUrl) {
    const parsed = new URL(remoteUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid E2E_API_URL protocol: ${parsed.protocol}`);
    }
    return { baseUrl: remoteUrl.replace(/\/+$/, ''), close: async () => {} };
  }

  const devServerEntry = path.join(ROOT, 'services', 'api', 'dist', 'devServer.js');
  ensureBuilt(devServerEntry, ['@blanketrun/shared', '@blanketrun/api']);

  const port = await getFreePort();
  const child = spawn(process.execPath, [devServerEntry], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), BLANKETRUN_TABLE: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForHttpOk(`${baseUrl}/healthz`, 10000);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(`${err instanceof Error ? err.message : String(err)}\n${stderr}`);
  }

  return {
    baseUrl,
    close: () =>
      new Promise((resolve) => {
        if (child.killed || child.exitCode !== null) {
          resolve();
          return;
        }
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
      }),
  };
}

export async function startWebTarget() {
  const remoteUrl = process.env.E2E_WEB_URL?.trim();
  if (remoteUrl) {
    const parsed = new URL(remoteUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid E2E_WEB_URL protocol: ${parsed.protocol}`);
    }
    return { baseUrl: remoteUrl.replace(/\/+$/, ''), close: async () => {} };
  }

  const distDir = path.join(ROOT, 'apps', 'web', 'dist');
  const indexPath = path.join(distDir, 'index.html');
  ensureBuilt(indexPath, ['@blanketrun/shared', '@blanketrun/web']);

  const server = http.createServer((req, res) => {
    const rawPath = (req.url ?? '/').split('?')[0] ?? '/';
    let urlPath = rawPath;
    try {
      urlPath = decodeURIComponent(rawPath);
    } catch {
      urlPath = '/';
    }
    const safeRel = urlPath.replace(/^[/\\]+/, '');
    let filePath = safeRel ? path.resolve(distDir, safeRel) : indexPath;
    if (
      (filePath !== indexPath && !filePath.startsWith(distDir + path.sep)) ||
      !fs.existsSync(filePath) ||
      fs.statSync(filePath).isDirectory()
    ) {
      filePath = indexPath;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'content-type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  const port = await getFreePort();
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

export async function apiJson(baseUrl, routePath, { method = 'GET', body, role } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (role) headers['x-actor-role'] = role;

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, headers: res.headers, data };
}
