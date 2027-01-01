import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePublicPath, fullRequestPath, MAX_PUBLIC_PATH } from '../lib/path-sanitizer.js';
import { onRequest } from '../functions/_middleware.js';

test('ordinary unknown directories and filenames remain useful, with query and fragment removed', () => {
  for (const path of ['/backup/config.old.php', '/some-panel/login', '/vendor-other/config.bak', '/uploads/archive.zip']) assert.equal(sanitizePublicPath(path), path);
  assert.equal(sanitizePublicPath('/backup/config.old.php?token=do-not-store#secret'), '/backup/config.old.php');
});

test('email, identifiers, credential-shaped segments and contextual secrets are masked', () => {
  const cases = [
    ['/users/alice@example.com', '/users/[email]'],
    ['/people/alice%40example.com', '/people/[email]'],
    ['/people/alice%2540example.com', '/people/[email]'],
    ['/reset-password/shortSecret/anything', '/reset-password/[token]/[token]'],
    ['/token/abc', '/token/[token]'],
    ['/auth/shortSecret', '/auth/[token]'],
    ['/reset.php/shortSecret', '/reset.php/[token]'],
    ['/users/alice/settings', '/users/[id]/settings'],
    ['/object/550e8400-e29b-41d4-a716-446655440000', '/object/[id]'],
    ['/source/203.0.113.42', '/source/[id]'],
    ['/order/12345678', '/order/[id]'],
    ['/object/abcdef0123456789', '/object/[token]'],
    ['/auth/ghp_exampleToken', '/auth/[token]'],
    ['/file/access_token=shortSecret', '/file/[token]'],
    ['/file/' + 'a'.repeat(70), '/file/[token]']
  ];
  for (const [raw, expected] of cases) assert.equal(sanitizePublicPath(raw), expected, raw);
});

test('encoded HTML, controls, malformed escapes, embedded separators and bidi are not echoed', () => {
  for (const segment of ['%3Cscript%3E', '%00', '%E2%80%AEexe', '%ZZ', '%2Freset%2Fsecret', '%3Ftoken=secret', '%2525252540', '..', '%2e%2e', 'name;secret']) {
    assert.equal(sanitizePublicPath('/unknown/' + segment), '/unknown/[redacted]', segment);
  }
  assert.equal(sanitizePublicPath('https://other.test/path'), '/[redacted]');
});

test('output is bounded without cutting through a segment; existing masks remain masks', () => {
  for (const raw of ['/' + 'long-readable-file-name.php/'.repeat(40), '/' + 'a/'.repeat(50), '/' + 'x'.repeat(9000)]) {
    assert.ok(sanitizePublicPath(raw).length <= MAX_PUBLIC_PATH);
  }
  assert.match(sanitizePublicPath('/' + 'a/'.repeat(50)), /\[truncated\]$/);
  const path = '/users/[id]/reset/[token]';
  assert.equal(sanitizePublicPath(path), path);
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
