import http from 'node:http';
import { createServiceFromEnv, routeRequest } from './router.js';

const PORT = Number(process.env.PORT ?? 4000);
const service = createServiceFromEnv();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  let body: unknown = undefined;
  if (chunks.length > 0) {
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw.trim().length > 0) {
      try {
        body = JSON.parse(raw);
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'INVALID_JSON', message: 'Malformed JSON body' }));
        return;
      }
    }
  }

  const response = await routeRequest(service, {
    method: req.method ?? 'GET',
    path: url.pathname,
    body,
  });

  res.writeHead(response.statusCode, response.headers);
  res.end(response.body);
});

server.listen(PORT, () => {
  console.log(`[BlanketRun API] Local server listening on http://localhost:${PORT}`);
});

