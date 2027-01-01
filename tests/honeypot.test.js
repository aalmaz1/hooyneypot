import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, record, DAILY_LIMIT, UNKNOWN_LIMIT, EXACT_DECOYS, isUnknownCandidate } from '../lib/honeypot.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as api } from '../functions/api/events.js';
test('classifies canonical targets without retaining user-controlled suffixes', () => {
  assert.deepEqual(classify('/.env.production'), { category: 'secrets', target: '/.env' });
  assert.equal(classify('/WP-ADMIN/users').target, '/wp-admin');
  assert.equal(classify('/admin/secret-token').target, '/admin');
  for (const path of ['/', '/api/events', '/style.css', '/administrator-guide', '/.environment']) assert.equal(classify(path), null);
});
test('trap never reads request body or returns attacker input', async () => {
  const response = await middleware({ request: new Request('https://example.test/.env?token=secret', { method: 'POST', body: '<script>bad</script>' }), env: {} });
  assert.equal(response.status, 404);
  assert.equal(await response.text(), 'Not found');
});
test('normal requests pass through', async () => {
  assert.equal(await middleware({ request: new Request('https://example.test/'), env: {}, next: () => 'next' }), 'next');
});
test('missing database is an explicit error, not fabricated activity', async () => {
  const response = await api({ request: new Request('https://example.test/api/events'), env: {} });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
test('database writes are bounded and contain no raw identifiers', async () => {
  const queries = [];
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(statements) { queries.push(...statements); } };
  await record(db, { category: 'secrets', target: '/.env', method: 'GET', country: 'DE' }, 1780000000);
  assert.equal(queries.length, 6);
  assert.equal(queries[2].args.at(-1), DAILY_LIMIT + 1);
  assert.equal(queries[3].args[10], DAILY_LIMIT);
});

test('expanded decoys have fixed categories and never retain arbitrary suffixes', () => {
  for (const [path, category] of Object.entries(EXACT_DECOYS)) {
    assert.deepEqual(classify(path.toUpperCase() + '/'), { target: path, category });
    const nested = classify(path + '/private-token');
    if (nested) assert.ok(!nested.target.includes('private-token'));

  }
  assert.equal(Object.keys(EXACT_DECOYS).length + 8, 50);
});

test('unknown collection excludes site content, API routes and asset misses', () => {
  for (const path of ['/', '/experiment', '/experiment.html', '/decoys/missing', '/api/events', '/api/private-token', '/favicon.ico', '/app.js', '/assets/font.woff2', '/robots.txt', '/sitemap.xml']) assert.equal(isUnknownCandidate(path), false, path);
  assert.equal(isUnknownCandidate('/unrecognized/private-token'), true);
});

test('unknown events preserve fallback response and store the full path without query text', async () => {
  const queries = [];
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries.push(...s); } };
  const fallback = new Response('Safe 404', { status: 404 });
  const response = await middleware({ request: new Request('https://example.test/unrecognized/reset/PATH_SECRET?token=QUERY_SECRET'), env: { DB: db }, next: () => fallback });
  assert.equal(response, fallback);
  assert.equal(queries.length, 7);
  assert.equal(queries[2].args[1], UNKNOWN_LIMIT + 1);
  assert.ok(JSON.stringify(queries).includes('/unrecognized/reset/PATH_SECRET'));
  assert.ok(!JSON.stringify(queries).includes('QUERY_SECRET'));
  assert.ok(JSON.stringify(queries).includes('/[unclassified]'));
});

test('unknown collection never records successful pages or asset/API misses', async () => {
  for (const [path, status] of [['/unrecognized', 200], ['/app.js', 404], ['/api/missing', 404]]) {
    const fallback = new Response('', { status });
    const response = await middleware({ request: new Request('https://example.test' + path), env: { DB: { batch() { assert.fail('must not write'); } } }, next: () => fallback });
    assert.equal(response, fallback);
  }
});
