import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPath, pathHint, classify, describeStoredEvent, EVENT_LABELS } from '../lib/classification.js';
import { messages } from '../public/i18n.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as api } from '../functions/api/events.js';

const cases = [
  ['/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php', 'phpunit', 'services', '/vendor/phpunit/…'],
  ['/phpunit/manual-test', 'phpunit', 'services', '/phpunit/…'],
  ['/WP-ADMIN/users', 'wordpress', 'cms', '/wp-admin'],
  ['/wp-content/plugins/private', 'wordpress', 'cms', '/wp-content/…'],
  ['/.env.production', 'env', 'secrets', '/.env'],
  ['/.git/objects/private', 'git', 'secrets', '/.git/config'],
  ['/.aws/credentials', 'aws', 'secrets', '/.aws/…'],
  ['/.ssh/id_rsa', 'ssh', 'secrets', '/.ssh/…'],
  ['/actuator/env', 'actuator_env', 'services', '/actuator/env'],
  ['/actuator/health', 'actuator_health', 'services', '/actuator/health'],
  ['/actuator/other', 'actuator', 'services', '/actuator/…'],
  ['/jenkins/login', 'jenkins', 'services', '/jenkins/login'],
  ['/swagger.json', 'api_spec', 'api', '/swagger.json'],
  ['/swagger-ui/index.html', 'swagger', 'api', '/swagger-ui/index.html'],
  ['/owa/auth/private', 'exchange', 'services', '/owa/…'],
  ['/autodiscover/autodiscover.xml', 'exchange', 'services', '/autodiscover/…'],
  ['/ecp/private', 'exchange', 'services', '/ecp/…'],
  ['/cgi-bin/private', 'cgi', 'services', '/cgi-bin/…'],
  ['/solr/admin/private', 'solr', 'services', '/solr/…'],
  ['/boaform/private', 'router', 'login', '/boaform/…']
];

test('specific rules precede generic families and expose only canonical vocabulary', () => {
  for (const [path, event_type, category, target] of cases) {
    assert.deepEqual(matchPath(path), { event_type, category, target }, path);
    assert.equal(pathHint(path), target, path);
    assert.deepEqual(classify(path), { category, target }, path);
    assert.equal(describeStoredEvent({ target, path_hint: target }).event_type, event_type, path);
  }
});

test('similar strings, encoded segments and generic directories do not imply a known probe', () => {
  for (const path of ['/vendor/phpunit-other/SECRET', '/wp-administer', '/.environment', '/.ssh-other', '/actuator-health', '/phpunitish', '/%76endor/phpunit/SECRET', '/users/person@example.com']) {
    assert.equal(classify(path), null, path);
  }
  for (const path of ['/vendor/SECRET', '/uploads/SECRET', '/.well-known/SECRET']) {
    assert.equal(classify(path), null);
    assert.equal(matchPath(path).event_type, 'unknown');
    assert.ok(!pathHint(path).includes('SECRET'));
  }
});

test('historical labels use only saved patterns; recorded category and counters are not rewritten', () => {
  const old = { category: 'unknown', target: '/[unclassified]', path_hint: '/vendor/phpunit/…', id: 12 };
  const event = describeStoredEvent(old);
  assert.equal(event.event_type, 'phpunit');
  assert.equal(event.category, 'unknown');
  assert.equal(event.classification_basis, 'stored_pattern');
  assert.deepEqual(old, { category: 'unknown', target: '/[unclassified]', path_hint: '/vendor/phpunit/…', id: 12 });
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: null }).event_type, 'unknown');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/[redacted]' }).classification_basis, 'unavailable');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/actuator/…' }).event_type, 'actuator');
  assert.equal(describeStoredEvent({ target: '/.env' }).classification_basis, 'canonical_target');
});

test('every subtype has an English label and Russian translation without exploit-success claims', () => {
  for (const label of Object.values(EVENT_LABELS)) {
    assert.equal(typeof messages[label], 'string', label);
    assert.doesNotMatch(label, /confirmed attack|successful|exploited/i);
  }
});

test('new PHPUnit requests are classified before unknown handling and use the known-event budget', async () => {
  let queries;
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries = s; } };
  const response = await middleware({ request: new Request('https://example.test/vendor/phpunit/SECRET?token=SECRET'), env: { DB: db }, next() { assert.fail('recognized probe must not fall through'); } });
  assert.equal(response.status, 404);
  assert.equal(queries.length, 6);
  assert.ok(JSON.stringify(queries).includes('/vendor/phpunit/…'));
  assert.ok(!JSON.stringify(queries).includes('SECRET'));
});

test('public API supplies precise event types while preserving historical category/statistics', async () => {
  const event = { category: 'unknown', target: '/[unclassified]', path_hint: '/vendor/phpunit/…' };
  const db = { prepare() { return { bind() { return {}; } }; }, async batch() { return [{ results: [event] }, { results: [{ total: 1, secrets: 0 }] }, { results: [] }, { results: [] }, { results: [] }]; } };
  const response = await api({ request: new Request('https://example.test/api/events'), env: { DB: db } });
  const data = await response.json();
  assert.equal(data.events[0].event_type, 'phpunit');
  assert.equal(data.events[0].category, 'unknown');
  assert.equal(data.stats.total, 1);
  assert.equal(data.stats.secrets, 0);
});
