import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePublicPath, fullRequestPath } from '../lib/path-sanitizer.js';
import { onRequest } from '../functions/_middleware.js';

test('ordinary paths remain complete, with query and fragment removed', () => {
  for (const path of ['/backup/config.old.php', '/some-panel/login', '/vendor-other/config.bak', '/uploads/archive.zip']) {
    assert.equal(sanitizePublicPath(path), path);
  }
  assert.equal(sanitizePublicPath('/backup/config.old.php?token=do-not-store#secret'), '/backup/config.old.php');
});

test('every path segment is preserved, including email, identifiers and secrets', () => {
  const paths = [
    '/users/alice@example.com',
    '/people/alice%40example.com',
    '/people/alice%2540example.com',
    '/reset-password/shortSecret/anything',
    '/token/abc',
    '/auth/shortSecret',
    '/reset.php/shortSecret',
    '/users/alice/settings',
    '/object/550e8400-e29b-41d4-a716-446655440000',
    '/source/203.0.113.42',
    '/order/12345678',
    '/object/abcdef0123456789',
    '/auth/ghp_exampleToken',
    '/file/access_token=shortSecret',
    '/file/' + 'a'.repeat(70),
    '/[email]/client'
  ];
  for (const path of paths) assert.equal(sanitizePublicPath(path), path, path);
});

test('encoded and unusual path text is displayed rather than replaced', () => {
  const segments = ['%3Cscript%3E', '%00', '%E2%80%AEexe', '%ZZ', '%2Freset%2Fsecret', '%3Ftoken=secret', '%2525252540', '..', '%2e%2e', 'name;secret'];
  for (const segment of segments) {
    const path = '/unknown/' + segment;
    assert.equal(sanitizePublicPath(path), path, segment);
  }
  assert.equal(sanitizePublicPath('https://other.test/path'), '/[redacted]');
});

test('full paths are not truncated, including paths longer than the legacy limit', () => {
  const paths = [
    '/' + 'long-readable-file-name.php/'.repeat(40),
    '/' + 'a/'.repeat(50),
    '/' + 'x'.repeat(9000),
    '/users/[id]/reset/[token]'
  ];
  for (const path of paths) assert.equal(sanitizePublicPath(path), path);
});

test('full request paths preserve every segment and remove only query and fragment', () => {
  const cases = [
    ['/users/alice@example.com', '/users/alice@example.com'],
    ['/reset-password/shortSecret/anything', '/reset-password/shortSecret/anything'],
    ['/unknown/%3Cscript%3E', '/unknown/%3Cscript%3E'],
    ['/object/550e8400-e29b-41d4-a716-446655440000', '/object/550e8400-e29b-41d4-a716-446655440000'],
    ['/backup/config.old.php?token=do-not-store#secret', '/backup/config.old.php'],
    ['/a/'.repeat(50), '/a/'.repeat(50)]
  ];
  for (const [raw, expected] of cases) assert.equal(fullRequestPath(raw), expected, raw);
  assert.equal(fullRequestPath('https://other.test/path'), null);
});

test('unknown storage receives the full path; fallback, category and budgets remain intact', async () => {
  let queries;
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries = s; } };
  const fallback = new Response('Safe 404', { status: 404 });
  const response = await onRequest({ request: new Request('https://example.test/new-panel/reset-password/shortSecret?key=querySecret'), env: { DB: db }, next: () => fallback });
  assert.equal(response, fallback);
  assert.equal(queries.length, 7, 'unknown sub-budget still used');
  const stored = JSON.stringify(queries);
  assert.ok(stored.includes('/new-panel/reset-password/shortSecret'));
  assert.ok(stored.includes('/[unclassified]'));
  assert.ok(!stored.includes('querySecret'));
});

test('known families keep a canonical target and also store the full requested path', async () => {
  let queries;
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries = s; } };
  await onRequest({ request: new Request('https://example.test/vendor/phpunit/personal@example.com'), env: { DB: db }, next() { assert.fail(); } });
  const insert = queries.find(query => query.sql.startsWith('INSERT INTO events'));
  assert.equal(insert.args[2], '/vendor/phpunit/…');
  assert.equal(insert.args[7], '/vendor/phpunit/personal@example.com');
});
