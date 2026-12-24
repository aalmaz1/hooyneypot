import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sealPath, openSealed, matchesSecret, revealConfigured } from '../lib/seal.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as reveal } from '../functions/api/reveal.js';
import { onRequest as api } from '../functions/api/events.js';

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
const SECRET = 'operator-secret-value-123456';
const env = () => ({ REVEAL_KEY: KEY, REVEAL_SECRET: SECRET });

function captureDb(row = null) {
  const queries = [];
  return {
    queries,
    prepare(sql) { return { bind(...args) { return { sql, args, async first() { return row; } }; } }; },
    async batch(statements) { queries.push(...statements); }
  };
}

test('the reveal feature stays off unless both key and secret are configured', async () => {
  assert.equal(revealConfigured({}), false);
  assert.equal(revealConfigured({ REVEAL_KEY: KEY }), false);
  assert.equal(revealConfigured({ REVEAL_SECRET: SECRET }), false);
  assert.equal(revealConfigured({ REVEAL_KEY: KEY, REVEAL_SECRET: 'short' }), false);
  assert.equal(revealConfigured({ REVEAL_KEY: btoa('too-short'), REVEAL_SECRET: SECRET }), false);
  assert.equal(revealConfigured(env()), true);
  assert.equal(await sealPath('/..%2f..%2fetc%2fpasswd', {}), null);
});

test('a sealed path round-trips and a wrong key or tampered blob reveals nothing', async () => {
  const sealed = await sealPath('/..%2f..%2fetc%2fpasswd', env());
  assert.equal(typeof sealed, 'string');
  assert.ok(!sealed.includes('etc'), 'ciphertext must not contain the plain path');
  assert.equal(await openSealed(sealed, env()), '/..%2f..%2fetc%2fpasswd');
  const otherKey = btoa(String.fromCharCode(...new Array(32).fill(7)));
  assert.equal(await openSealed(sealed, { ...env(), REVEAL_KEY: otherKey }), null);
  assert.equal(await openSealed(sealed.slice(0, -4) + 'AAAA', env()), null);
  assert.equal(await openSealed('not-base64!!', env()), null);
  const a = await sealPath('/same', env());
  const b = await sealPath('/same', env());
  assert.notEqual(a, b, 'each sealed copy uses a fresh IV');
});

test('the secret comparison accepts only the configured value', () => {
  assert.equal(matchesSecret(SECRET, SECRET), true);
  assert.equal(matchesSecret(SECRET + 'x', SECRET), false);
  assert.equal(matchesSecret('', SECRET), false);
  assert.equal(matchesSecret(SECRET, ''), false);
  assert.equal(matchesSecret(undefined, SECRET), false);
});

test('only paths the masker had to redact are sealed', async () => {
  for (const [path, sealed] of [['/..%2f..%2fetc%2fpasswd', true], ['/backup/config.old.php', false], ['/.env', false]]) {
    const db = captureDb();
    await middleware({ request: new Request('https://example.test' + path), env: { DB: db, ...env() }, next: () => new Response('', { status: 404 }) });
    const insert = db.queries.find(query => query.sql.startsWith('INSERT INTO events'));
    assert.ok(insert, path);
    assert.equal(insert.sql.includes('sealed_path'), sealed, path);
    if (sealed) assert.equal(typeof insert.args[9], 'string', path);
    assert.ok(!JSON.stringify(insert.args).includes('etc/passwd'), 'no plaintext leak in the statement');
  }
});

test('a deployment without reveal keys stores no sealed column value', async () => {
  const db = captureDb();
  await middleware({ request: new Request('https://example.test/..%2f..%2fetc%2fpasswd'), env: { DB: db }, next: () => new Response('', { status: 404 }) });
  const insert = db.queries.find(query => query.sql.startsWith('INSERT INTO events'));
  assert.ok(!insert.sql.includes('sealed_path'), 'an unconfigured deployment never depends on the sealed column');
});

test('the public events API never selects the sealed column', async () => {
  const db = { prepare(sql) { return { bind() { return { sql }; } }; }, async batch() { return Array.from({ length: 7 }, () => ({ results: [] })).map((row, i) => (i === 6 ? { results: [{ total: 1, started_at: 1796428800 }] } : row)); } };
  await api({ request: new Request('https://example.test/api/events'), env: { DB: db } });
  const source = await readFile(new URL('../functions/api/events.js', import.meta.url), 'utf8');
  assert.ok(!source.includes('sealed_path'), 'the public API must not read sealed paths');
});

test('the reveal endpoint requires POST, a configured key, a valid id and the secret', async () => {
  assert.equal((await reveal({ request: new Request('https://example.test/api/reveal'), env: { DB: captureDb() } })).status, 404);
  const post = body => new Request('https://example.test/api/reveal', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  assert.equal((await reveal({ request: new Request('https://example.test/api/reveal'), env: { DB: captureDb(), ...env() } })).status, 405);
  assert.equal((await reveal({ request: post({ id: 'x', secret: SECRET }), env: { DB: captureDb(), ...env() } })).status, 400);
  assert.equal((await reveal({ request: post({ id: 1, secret: 'wrong-secret-value-123456' }), env: { DB: captureDb(), ...env() } })).status, 403);
  assert.equal((await reveal({ request: post({ id: 1, secret: SECRET }), env: { DB: captureDb({ sealed_path: null }), ...env() } })).status, 404);
});

test('a successful reveal returns the stored path and is never cached', async () => {
  const sealed = await sealPath('/reset/%00/passwd', env());
  const response = await reveal({ request: new Request('https://example.test/api/reveal', { method: 'POST', body: JSON.stringify({ id: 7, secret: SECRET }) }), env: { DB: captureDb({ sealed_path: sealed }), ...env() } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { id: 7, path: '/reset/%00/passwd' });
});

test('a tampered or foreign sealed row reports nothing instead of failing open', async () => {
  const response = await reveal({ request: new Request('https://example.test/api/reveal', { method: 'POST', body: JSON.stringify({ id: 3, secret: SECRET }) }), env: { DB: captureDb({ sealed_path: 'garbage' }), ...env() } });
  assert.equal(response.status, 404);
});

test('five clicks on a masked path open the operator form and only the server can confirm the path', async () => {
  const { parseHTML } = await import('linkedom');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const event = { id: 42, category: 'unknown', event_type: 'unknown', target: '/[unclassified]', path_hint: '/[redacted]', created_at: 1796400000, country: 'XX', method: 'GET' };
  const data = { events: [event], stats: { total: 1 }, hours: [], targets: [], updatedAt: 1796400000 };
  const calls = [];
  const fetchStub = async (url, options = {}) => {
    calls.push({ url, options });
    if (url === '/api/reveal') return new Response(JSON.stringify({ id: 42, path: '/..%2f..%2fetc%2fpasswd' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    return Response.json(data);
  };
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem: () => null, setItem() {} }, fetchStub, () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));

  const cell = [...document.querySelectorAll('#events tr td')][4];
  assert.match(cell.textContent, /Path redacted/);
  assert.equal(cell.classList.contains('path-reveal'), true, 'a masked path is marked as checkable');

  for (let i = 0; i < 4; i++) cell.dispatchEvent(new window.Event('click'));
  assert.equal(cell.querySelector('.reveal-form'), null, 'four clicks are not enough');

  cell.dispatchEvent(new window.Event('click'));
  const form = cell.querySelector('.reveal-form');
  assert.ok(form, 'the fifth click opens the operator form');
  assert.equal(form.querySelector('input').type, 'password');

  form.querySelector('input').value = 'operator-secret-value-123456';
  form.dispatchEvent(new window.Event('submit'));
  await new Promise(resolve => setTimeout(resolve, 0));

  const revealCall = calls.find(call => call.url === '/api/reveal');
  assert.ok(revealCall, 'the secret is checked on the server, not in the bundle');
  assert.equal(revealCall.options.method, 'POST');
  assert.deepEqual(JSON.parse(revealCall.options.body), { id: 42, secret: 'operator-secret-value-123456' });
  assert.match(cell.textContent, /\.\.%2f\.\.%2fetc%2fpasswd|\.\.%2F\.\.%2Fetc%2Fpasswd/);
});

test('a rejected secret keeps the cell masked and shows no path', async () => {
  const { parseHTML } = await import('linkedom');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const data = { events: [{ id: 5, category: 'unknown', target: '/[unclassified]', path_hint: '/[redacted]', created_at: 1796400000, country: 'XX', method: 'GET' }], stats: { total: 1 }, hours: [], targets: [], updatedAt: 1796400000 };
  const fetchStub = async url => (url === '/api/reveal' ? new Response(JSON.stringify({ error: 'Not authorised' }), { status: 403 }) : Response.json(data));
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem: () => null, setItem() {} }, fetchStub, () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  const cell = [...document.querySelectorAll('#events tr td')][4];
  for (let i = 0; i < 5; i++) cell.dispatchEvent(new window.Event('click'));
  const form = cell.querySelector('.reveal-form');
  form.querySelector('input').value = 'wrong-secret-value-123456';
  form.dispatchEvent(new window.Event('submit'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(cell.textContent, /Wrong secret/);
  assert.equal(cell.querySelector('.revealed-path'), null);
});

test('a database without migration 0006 still records the event, without the sealed copy', async () => {
  const batches = [];
  const db = {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      if (statements.some(statement => statement.sql.includes('sealed_path'))) throw new Error('no such column: sealed_path');
      batches.push(statements);
    }
  };
  await middleware({ request: new Request('https://example.test/..%2f..%2fetc%2fpasswd'), env: { DB: db, ...env() }, next: () => new Response('', { status: 404 }) });
  assert.equal(batches.length, 1, 'the event survives; only the operator copy is dropped');
  const insert = batches[0].find(statement => statement.sql.startsWith('INSERT INTO events'));
  assert.ok(!insert.sql.includes('sealed_path'), 'the retry omits the sealed column entirely');
});
