import assert from 'node:assert/strict';
import test from 'node:test';
import { startWebTarget } from './helpers.mjs';

test('Web SPA smoke: serves index.html, root mount, title, and built bundle assets cleanly', async (t) => {
  const web = await startWebTarget();
  t.after(async () => {
    await web.close();
  });

  const pageRes = await fetch(web.baseUrl);
  assert.equal(pageRes.status, 200);
  const contentType = pageRes.headers.get('content-type') ?? '';
  assert.match(contentType, /text\/html/i);

  const html = await pageRes.text();
  assert.match(html, /<html\s+lang="en">/i);
  assert.match(html, /<div\s+id="root"><\/div>/i);
  assert.match(html, /BlanketRun/i);

  const scriptMatch = /<script[^>]+src="([^"]+)"/i.exec(html);
  assert.ok(scriptMatch?.[1], 'Expected built script bundle tag in served HTML');

  const assetUrl = new URL(scriptMatch[1], `${web.baseUrl}/`).toString();
  const assetRes = await fetch(assetUrl);
  assert.equal(assetRes.status, 200);
});
