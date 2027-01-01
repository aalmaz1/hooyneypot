import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { sealPath, openSealed } from '../lib/seal.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as reveal } from '../functions/api/reveal.js';
import { onRequest as api } from '../functions/api/events.js';

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
// sealPath is retained only to create fixtures for rows written by the old
// masking version. New request handling never calls it and needs no secret.
const legacyEnv = () => ({ REVEAL_KEY: KEY, REVEAL_SECRET: 'legacy-fixture-secret' });

function captureDb(row = null) {
  const queries = [];
  return {
    queries,
    prepare(sql) { return { bind(...args) { return { sql, args, async first() { return row; } }; } }; },
    async batch(statements) { queries.push(...statements); }
  };
}

function apiDb(rows, rejectSealed = false) {
  return {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      if (rejectSealed && statements.some(statement => statement.sql?.includes('sealed_path'))) throw new Error('no such column: sealed_path');
      return [
        { results: rows },
        { results: [{ total: 1, countries: 1, secrets: 0 }] },
        { results: [] },
        { results: [] },
        { results: [] },
        { results: [{ count: 0 }] },
        { results: [{ total: 1, started_at: 1796428800 }] }
      ];
    }
  };
}

const post = body => new Request('https://example.test/api/reveal', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

test('new events store complete paths without sealing or a secret', async () => {
  for (const path of ['/reset-password/shortSecret', '/users/alice@example.com', '/..%2f..%2fetc%2fpasswd']) {
    const db = captureDb();
    await middleware({ request: new Request('https://example.test' + path + '?token=querySecret'), env: { DB: db, ...legacyEnv() }, next: () => new Response('', { status: 404 }) });
    const insert = db.queries.find(query => query.sql.startsWith('INSERT INTO events'));
    assert.ok(insert, path);
    assert.ok(!insert.sql.includes('sealed_path'), path);
    assert.equal(insert.args[7], path, path);
    assert.ok(!JSON.stringify(insert.args).includes('querySecret'), path);
  }
});

test('legacy sealed paths open with the key alone and ciphertext is never returned', async () => {
  const fullPath = '/reset/%00/passwd';
  const sealed = await sealPath(fullPath, legacyEnv());
  const row = { id: 7, created_at: 1796400000, category: 'unknown', target: '/[unclassified]', path_hint: '/[redacted]', sealed_path: sealed, method: 'GET', country: 'XX' };
  const response = await api({ request: new Request('https://example.test/api/events'), env: { DB: apiDb([row]), REVEAL_KEY: KEY } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.events[0].path_hint, fullPath);
  assert.ok(!('sealed_path' in data.events[0]));
  assert.ok(!JSON.stringify(data).includes(sealed));
});

test('legacy AES-GCM fixtures still reject a wrong key and tampering', async () => {
  const sealed = await sealPath('/reset/%00/passwd', legacyEnv());
  assert.equal(await openSealed(sealed, { REVEAL_KEY: KEY }), '/reset/%00/passwd');
  const otherKey = btoa(String.fromCharCode(...new Array(32).fill(7)));
  assert.equal(await openSealed(sealed, { REVEAL_KEY: otherKey }), null);
  assert.equal(await openSealed(sealed.slice(0, -4) + 'AAAA', { REVEAL_KEY: KEY }), null);
  assert.equal(await openSealed('not-base64!!', { REVEAL_KEY: KEY }), null);
});

test('the compatibility reveal endpoint ignores an old secret and needs no key for plain paths', async () => {
  const row = { sealed_path: null, path_hint: '/reset/password', target: '/reset/password' };
  const response = await reveal({ request: post({ id: 7, secret: 'wrong-old-secret' }), env: { DB: captureDb(row) } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { id: 7, path: '/reset/password' });
  assert.equal((await reveal({ request: new Request('https://example.test/api/reveal'), env: { DB: captureDb(row) } })).status, 405);
  assert.equal((await reveal({ request: post({ id: 'x' }), env: { DB: captureDb(row) } })).status, 400);
  assert.equal((await reveal({ request: post({ id: 1 }), env: { DB: captureDb(null) } })).status, 404);
});

test('the compatibility reveal endpoint decrypts old rows without REVEAL_SECRET', async () => {
  const sealed = await sealPath('/reset/%00/passwd', legacyEnv());
  const response = await reveal({ request: post({ id: 7 }), env: { DB: captureDb({ sealed_path: sealed, path_hint: '/[redacted]', target: '/[unclassified]' }), REVEAL_KEY: KEY } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id: 7, path: '/reset/%00/passwd' });
});

test('the events API falls back cleanly on a database without migration 0006', async () => {
  const row = { id: 8, created_at: 1796400000, category: 'unknown', target: '/[unclassified]', path_hint: '/full/path', method: 'GET', country: 'XX' };
  const response = await api({ request: new Request('https://example.test/api/events'), env: { DB: apiDb([row], true) } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).events[0].path_hint, '/full/path');
});

test('the browser shows full paths directly and never opens a secret form', async () => {
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(bundle, /Operator secret|reveal-form|Path redacted/);
  const { document, window } = parseHTML(html);
  const event = { id: 42, category: 'unknown', event_type: 'unknown', target: '/[unclassified]', path_hint: '/users/alice@example.com/client', created_at: 1796400000, country: 'XX', method: 'GET' };
  const literalEvent = { ...event, id: 43, path_hint: '/[email]/client' };
  const data = { events: [event, literalEvent], stats: { total: 2 }, hours: [], targets: [], updatedAt: 1796400000 };
  const calls = [];
  const fetchStub = async (url, options = {}) => { calls.push({ url, options }); return Response.json(data); };
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem: () => null, setItem() {} }, fetchStub, () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  const cell = [...document.querySelectorAll('#events tr td')][4];
  assert.match(cell.textContent, /\/users\/alice@example\.com\/client/);
  assert.match(document.querySelector('#events').textContent, /\/\[email\]\/client/);
  assert.equal(cell.querySelector('.reveal-form'), null);
  assert.equal(cell.classList.contains('path-reveal'), false);
  for (let i = 0; i < 5; i++) cell.dispatchEvent(new window.Event('click'));
  assert.equal(cell.querySelector('.reveal-form'), null);
  assert.ok(!calls.some(call => call.url === '/api/reveal'));
});

test('an unavailable legacy placeholder has no secret form', async () => {
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const { document } = parseHTML(html);
  const data = { events: [{ id: 5, category: 'unknown', target: '/[unclassified]', path_hint: '/[redacted]', created_at: 1796400000, country: 'XX', method: 'GET' }], stats: { total: 1 }, hours: [], targets: [], updatedAt: 1796400000 };
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem: () => null, setItem() {} }, async () => Response.json(data), () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  const cell = [...document.querySelectorAll('#events tr td')][4];
  assert.match(cell.textContent, /Path not recorded/);
  assert.equal(cell.querySelector('.reveal-form'), null);
});

test('new writes do not depend on the optional sealed_path migration', async () => {
  const batches = [];
  const db = {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch(statements) { batches.push(statements); }
  };
  await middleware({ request: new Request('https://example.test/..%2f..%2fetc%2fpasswd'), env: { DB: db, ...legacyEnv() }, next: () => new Response('', { status: 404 }) });
  assert.equal(batches.length, 1);
  const insert = batches[0].find(statement => statement.sql.startsWith('INSERT INTO events'));
  assert.ok(!insert.sql.includes('sealed_path'));
});
