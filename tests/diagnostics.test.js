import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAddress, pathHint, publicSource } from '../lib/diagnostics.js';
import { onRequest } from '../functions/_middleware.js';

function edgeRequest(ip, path = '/vendor/phpunit/SECRET?token=SECRET') {
  const request = new Request('https://example.test' + path, { headers: { 'CF-Connecting-IP': ip } });
  Object.defineProperty(request, 'cf', { value: { country: 'DE' } });
  return request;
}
const secret = 'a-test-key-with-at-least-32-characters';

test('IPv4, compressed IPv6 and mapped addresses are normalized and masked', () => {
  assert.equal(parseAddress('203.0.113.42').masked, '203.0.113.xxx');
  assert.equal(parseAddress('2001:db8:abcd:1234::1').masked, '2001:db8:abcd:… (/48)');
  assert.deepEqual(parseAddress('::ffff:203.0.113.42'), parseAddress('203.0.113.42'));
  assert.equal(parseAddress('2001:db8::1').normalized, parseAddress('2001:0db8:0:0:0:0:0:1').normalized);
  for (const ip of ['', 'host.example', '256.0.0.1', '01.2.3.4', '1:2:3', '1::2::3', '2001:db8::1%eth0', ':::', '1:2:3:4:5:6:7:8:9']) assert.equal(parseAddress(ip), null, ip);
});

test('aliases are keyed, daily, normalized and absent without an adequate secret', async () => {
  const day = 1796400000;
  const a = await publicSource(edgeRequest('2001:db8::1'), secret, day);
  const equivalent = await publicSource(edgeRequest('2001:0db8:0:0:0:0:0:1'), secret, day);
  assert.deepEqual(a, equivalent);
  assert.match(a.source_id, /^source-[0-9a-f]{16}$/);
  assert.notEqual(a.source_id, (await publicSource(edgeRequest('2001:db8::1'), secret, day + 86400)).source_id);
  assert.notEqual(a.source_id, (await publicSource(edgeRequest('2001:db8::1'), secret + 'different', day)).source_id);
  assert.equal((await publicSource(edgeRequest('203.0.113.42'), 'short', day)).source_id, null);
  const local = new Request('https://example.test', { headers: { 'CF-Connecting-IP': '203.0.113.42' } });
  assert.deepEqual(await publicSource(local, secret), { masked_ip: null, source_id: null });
});

test('path hints never echo arbitrary user-supplied segments', () => {
  assert.equal(pathHint('/vendor/phpunit/SECRET'), '/vendor/phpunit/…');
  for (const path of ['/vendor-other/SECRET', '/reset-password/SECRET', '/users/person@example.com', '/%76endor/phpunit/SECRET', '/<script>']) assert.equal(pathHint(path), '/[redacted]');
  assert.equal(pathHint('/.aws/credentials'), '/.aws/…');
});

test('middleware persists only public diagnostics, never raw IP, URL, key or authorization', async () => {
  const queries = [];
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(statements) { queries.push(...statements); } };
  const response = await onRequest({ request: edgeRequest('203.0.113.42'), env: { DB: db, SOURCE_HASH_KEY: secret }, next: () => new Response('Not found', { status: 404 }) });
  assert.equal(response.status, 404);
  const stored = JSON.stringify(queries);
  for (const value of ['203.0.113.42', 'SECRET', secret, 'token=']) assert.ok(!stored.includes(value));
  assert.ok(stored.includes('203.0.113.xxx'));
  assert.ok(stored.includes('/vendor/phpunit/…'));
  assert.ok(stored.includes('source-'));
});
