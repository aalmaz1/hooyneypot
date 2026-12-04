import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, record, DAILY_LIMIT } from '../lib/honeypot.js';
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
  assert.equal(queries.length, 4);
  assert.equal(queries[2].args[1], DAILY_LIMIT + 1);
  assert.equal(queries[3].args.at(-1), DAILY_LIMIT);
});
