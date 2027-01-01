import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePathForClassification } from '../lib/path-sanitizer.js';
import { classify } from '../lib/honeypot.js';
import { onRequest } from '../functions/_middleware.js';

function captureDb() {
  const queries = [];
  const db = {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch(statements) { queries.push(...statements); }
  };
  return { queries, db };
}

test('percent-encoded endpoint names normalize before classification', () => {
  assert.equal(normalizePathForClassification('/%78mlrpc.php'), '/xmlrpc.php');
  assert.equal(normalizePathForClassification('/xmlrpc%2Ephp'), '/xmlrpc.php');
  assert.equal(normalizePathForClassification('/.%65nv'), '/.env');
  assert.equal(normalizePathForClassification('/%2Eenv'), '/.env');
  assert.equal(normalizePathForClassification('/docs/phpinfo%2Ephp'), '/docs/phpinfo.php');
  assert.equal(normalizePathForClassification('/production/.%65nv'), '/production/.env');

  assert.deepEqual(classify(normalizePathForClassification('/%78mlrpc.php')), { category: 'cms', target: '/xmlrpc.php' });
  assert.equal(classify(normalizePathForClassification('/.%65nv')).category, 'secrets');
  assert.equal(classify(normalizePathForClassification('/production/.%65nv')).category, 'secrets');
  assert.equal(classify(normalizePathForClassification('/docs/phpinfo%2Ephp')).category, 'services');
});

test('unsafe, malformed or unbounded encodings are not normalized', () => {
  for (const value of [
    '/admin/%2Fetc',            // encoded separator
    '/admin/%5Cetc',            // encoded backslash
    '/style%00.css',            // encoded control character
    '/%3Cscript%3E',            // encoded HTML brackets
    '/%2525252Eenv',            // more than three decoding rounds
    '/%ZZ',                     // malformed escape
    '/a/' + 'x'.repeat(9000),   // overlong path
    '/' + Array(13).fill('a').join('/'), // too many segments
    'relative/path',            // no leading slash
    42                          // not a string
  ]) assert.equal(normalizePathForClassification(value), null, String(value));
});

test('encoded decoys use the known-category budget and retain the requested path', async () => {
  const { queries, db } = captureDb();
  const response = await onRequest({
    request: new Request('https://example.test/%78mlrpc.php'),
    env: { DB: db },
    next: () => new Response('Safe 404', { status: 404 })
  });
  assert.equal(response.status, 404);
  assert.equal(queries.length, 6, 'no 250/day unknown-budget statement is issued');
  const stored = JSON.stringify(queries);
  assert.ok(!stored.includes('/[unclassified]'));
  assert.ok(stored.includes('/%78mlrpc.php'), 'the full requested path is visible');
  assert.ok(stored.includes('/xmlrpc.php'), 'the canonical classification target is retained');
});

test('encoded nested secrets and phpinfo probes are classified at collection time', async () => {
  for (const [path, category] of [
    ['/production/.%65nv', 'secrets'],
    ['/docs/phpinfo%2Ephp', 'services'],
    ['/firebase%2Dkey.json', 'secrets']
  ]) {
    const { queries, db } = captureDb();
    await onRequest({
      request: new Request('https://example.test' + path),
      env: { DB: db },
      next: () => new Response('Safe 404', { status: 404 })
    });
    assert.equal(queries.length, 6, path);
    const stored = JSON.stringify(queries);
    assert.ok(stored.includes('"' + category + '"'), path + ' must be stored as ' + category);
    assert.ok(stored.includes(path), path + ' must retain the full requested path');
  }
});

test('encoded asset and API misses stay outside unknown collection', async () => {
  for (const path of ['/style%2Ecss', '/%61pi/missing', '/app%2Ejs']) {
    let written = false;
    const db = {
      prepare() { return { bind() { return {}; } }; },
      async batch() { written = true; }
    };
    const response = await onRequest({
      request: new Request('https://example.test' + path),
      env: { DB: db },
      next: () => new Response('', { status: 404 })
    });
    assert.equal(response.status, 404);
    assert.equal(written, false, path + ' must not be recorded');
  }
});

test('encoded separators fall back to raw classification but the full path is stored', async () => {
  const { queries, db } = captureDb();
  await onRequest({
    request: new Request('https://example.test/api%2Fmissing'),
    env: { DB: db },
    next: () => new Response('Safe 404', { status: 404 })
  });
  const stored = JSON.stringify(queries);
  assert.ok(stored.includes('/api%2Fmissing'), 'the requested path is not masked');
  assert.ok(stored.includes('/[unclassified]'));
  assert.equal(queries.length, 7, 'fallback still uses the unknown sub-budget');
});

test('encoded unknown paths retain the full path and exclude query text', async () => {
  const { queries, db } = captureDb();
  await onRequest({
    request: new Request('https://example.test/reset%2Dpassword/PATH_SECRET?token=QUERY_SECRET'),
    env: { DB: db },
    next: () => new Response('Safe 404', { status: 404 })
  });
  assert.equal(queries.length, 7, 'genuinely unknown requests still use the 250/day sub-budget');
  const stored = JSON.stringify(queries);
  assert.ok(stored.includes('/reset%2Dpassword/PATH_SECRET'));
  assert.ok(stored.includes('/[unclassified]'));
  assert.ok(!stored.includes('QUERY_SECRET'));
});
