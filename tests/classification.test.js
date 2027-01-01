import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPath, classify, describeStoredEvent, EVENT_LABELS } from '../lib/classification.js';
import { messages } from '../src/i18n.js';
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
  ['/.config/gcloud/application_default_credentials.json', 'gcp', 'secrets', '/.config/gcloud/…'],
  ['/firebase-adminsdk.json', 'gcp', 'secrets', '/firebase-adminsdk.json'],
  ['/gcp-key.json', 'gcp', 'secrets', '/gcp-key.json'],
  ['/service-account.json', 'gcp', 'secrets', '/service-account.json'],
  ['/application_default_credentials.json', 'gcp', 'secrets', '/application_default_credentials.json'],
  ['/config/app/.env', 'env', 'secrets', '/config/app/.env'],
  ['/production/.env.local', 'env', 'secrets', '/production/.env.local'],
  ['/.pypirc', 'pypirc', 'secrets', '/.pypirc'],
  ['/.npmrc', 'npmrc', 'secrets', '/.npmrc'],
  ['/.netrc', 'netrc', 'secrets', '/.netrc'],
  ['/.git-credentials', 'git_credentials', 'secrets', '/.git-credentials'],
  ['/app/.gitconfig', 'gitconfig', 'secrets', '/app/.gitconfig'],
  ['/phpinfo.php', 'phpinfo', 'services', '/phpinfo.php'],
  ['/staging/phpinfo.php', 'phpinfo', 'services', '/staging/phpinfo.php'],
  ['/php-info.php', 'phpinfo', 'services', '/php-info.php'],
  ['/_phpinfo.php', 'phpinfo', 'services', '/_phpinfo.php'],
  ['/old_phpinfo.php', 'phpinfo', 'services', '/old_phpinfo.php'],
  ['/phpversion.php', 'phpinfo', 'services', '/phpversion.php'],
  ['/phpinfo.php.bak', 'phpinfo', 'services', '/phpinfo.php.bak'],
  ['/phpinfo.php~', 'phpinfo', 'services', '/phpinfo.php~'],
  ['/phpinfo', 'phpinfo', 'services', '/phpinfo'],
  ['/_profiler/phpinfo', 'phpinfo', 'services', '/_profiler/phpinfo'],
  ['/uploads/phpinfo.php', 'phpinfo', 'services', '/uploads/phpinfo.php'],
  ['/admin/phpinfo.php', 'admin', 'login', '/admin'],
  ['/server-status.php', 'server_status', 'files', '/server-status.php'],
  ['/server-info.php', 'server_info', 'services', '/server-info.php'],
  ['/.ssh/id_rsa', 'ssh', 'secrets', '/.ssh/…'],
  ['/actuator/env', 'actuator_env', 'services', '/actuator/env'],
  ['/actuator/health', 'actuator_health', 'services', '/actuator/health'],
  ['/actuator/other', 'actuator', 'services', '/actuator/…'],
  ['/jenkins/login', 'jenkins', 'services', '/jenkins/login'],
  ['/swagger.json', 'api_spec', 'api', '/swagger.json'],
  ['/api-docs.json', 'api_spec', 'api', '/api-docs.json'],
  ['/swagger-config.json', 'swagger', 'api', '/swagger-config.json'],
  ['/.well-known/openid-configuration', 'oidc', 'api', '/.well-known/openid-configuration'],
  ['/config/database.php', 'config', 'config', '/config/database.php'],
  ['/application/config/database.php', 'config', 'config', '/application/config/database.php'],
  ['/system/application/config/database.php', 'config', 'config', '/system/application/config/database.php'],
  ['/config/parameters.yml', 'config', 'config', '/config/parameters.yml'],
  ['/app/config/parameters.yml', 'config', 'config', '/app/config/parameters.yml'],
  ['/sites/default/settings.local.php', 'config', 'config', '/sites/default/settings.local.php'],
  ['/package.json', 'manifest', 'files', '/package.json'],
  ['/composer.json', 'manifest', 'files', '/composer.json'],
  ['/env.json', 'config', 'config', '/env.json'],
  ['/runtime-config.json', 'config', 'config', '/runtime-config.json'],
  ['/firebase-config.json', 'config', 'config', '/firebase-config.json'],
  ['/manifest.json', 'web_manifest', 'files', '/manifest.json'],
  ['/.vite/manifest.json', 'vite_manifest', 'files', '/.vite/manifest.json'],
  ['/v2/api-docs', 'api_spec', 'api', '/v2/api-docs'],
  ['/v3/api-docs', 'api_spec', 'api', '/v3/api-docs'],
  ['/swagger/v1/swagger.json', 'api_spec', 'api', '/swagger/v1/swagger.json'],
  ['/swagger-ui/index.html', 'swagger', 'api', '/swagger-ui/index.html'],
  ['/swagger-ui/swagger-config', 'swagger', 'api', '/swagger-ui/swagger-config'],
  ['/owa/auth/private', 'exchange', 'services', '/owa/…'],
  ['/autodiscover/autodiscover.xml', 'exchange', 'services', '/autodiscover/…'],
  ['/ecp/private', 'exchange', 'services', '/ecp/…'],
  ['/cgi-bin/private', 'cgi', 'services', '/cgi-bin/…'],
  ['/solr/admin/private', 'solr', 'services', '/solr/…'],
  ['/boaform/private', 'router', 'login', '/boaform/…'],
  ['/db.sql', 'backup', 'files', '/db.sql'],
  ['/app/db.sql.gz', 'backup', 'files', '/app/db.sql.gz'],
  ['/config.yml', 'config', 'config', '/config.yml'],
  ['/deploy/config.yaml', 'config', 'config', '/deploy/config.yaml'],
  ['/netlify.toml', 'config', 'config', '/netlify.toml'],
  ['/fly.toml', 'config', 'config', '/fly.toml'],
  ['/railway.toml', 'config', 'config', '/railway.toml'],
  ['/sftp-config.json', 'config', 'config', '/sftp-config.json'],
  ['/.htaccess', 'config', 'config', '/.htaccess'],
  ['/credentials.json', 'credentials', 'secrets', '/credentials.json'],
  ['/api/credentials.json', 'credentials', 'secrets', '/api/credentials.json'],
  ['/.htpasswd', 'htpasswd', 'secrets', '/.htpasswd'],
  ['/.pgpass', 'pgpass', 'secrets', '/.pgpass'],
  ['/.s3cfg', 's3cfg', 'secrets', '/.s3cfg'],
  ['/.vault-token', 'vault_token', 'secrets', '/.vault-token'],
  ['/.dev.vars', 'dev_vars', 'secrets', '/.dev.vars'],
  ['/terraform.tfstate', 'terraform', 'secrets', '/terraform.tfstate'],
  ['/id_rsa', 'ssh', 'secrets', '/id_rsa'],
  ['/backup/id_dsa', 'ssh', 'secrets', '/backup/id_dsa'],
  ['/.svn/wc.db', 'svn', 'secrets', '/.svn/…'],
  ['/.svn/entries', 'svn', 'secrets', '/.svn/…'],
  ['/.DS_Store', 'ds_store', 'files', '/.DS_Store'],
  ['/elmah.axd', 'aspnet_debug', 'services', '/elmah.axd'],
  ['/trace.axd', 'aspnet_debug', 'services', '/trace.axd']
];

test('popular scanner paths from 2026 probe reports are recognized and not confused with lookalikes', () => {
  for (const path of ['/config.yml.txt', '/myconfig.yml', '/api/mycredentials.json', '/id_rsa.pub', '/.svnignore', '/.htaccess.txt', '/db.txt', '/.DS_Store.bak', '/elmah.axd.html', '/.dev.varsx', '/constructor', '/__proto__']) {
    assert.equal(classify(path), null, path);
    assert.ok(!matchPath(path) || matchPath(path).event_type === 'unknown', path);
  }
});

test('specific rules precede generic families and expose only canonical vocabulary', () => {
  for (const [path, event_type, category, target] of cases) {
    assert.deepEqual(matchPath(path), { event_type, category, target }, path);
    assert.deepEqual(classify(path), { category, target }, path);
    assert.equal(describeStoredEvent({ target, path_hint: target }).event_type, event_type, path);
  }
});

// classify() intentionally stays raw-path only; percent-encoded paths are
// normalized by the middleware before classification (see encoded-paths.test.js).
test('similar strings and generic directories do not imply a known probe', () => {
  for (const path of ['/vendor/phpunit-other/SECRET', '/wp-administer', '/.environment', '/app/.environment', '/.ssh-other', '/actuator-health', '/phpunitish', '/%76endor/phpunit/SECRET', '/users/person@example.com', '/info', '/info.php', '/pinfo.php', '/i.php', '/p.php', '/pi.php', '/php.php', '/test.php', '/debug.php', '/phpinfo-guide', '/_environment', '/v4/api-docs', '/swagger/v2/swagger.json', '/swagger-ui/swagger-config.json', '/env', '/.well-known/openid-configuration/extra', '/foo/config/parameters.yml', '/vendor/package.json', '/api/env.json', '/api/key.json', '/assets/manifest.json', '/sa.json', '/keyfile.json', '/key.json', '/pypirc', '/.pypirc-other', '/.npmrc.bak', '/.netrc.txt', '/.git-credentials.json', '/app/gitconfig', '/.gitconfigs']) {
    assert.equal(classify(path), null, path);
  }
  assert.deepEqual(matchPath('/env'), { target: '/env', category: 'unknown', event_type: 'env_like' });
  assert.equal(classify('/env'), null, 'a generic env-like path stays in the unclassified category');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/env' }).event_type, 'env_like');
  assert.deepEqual(matchPath('/info.php'), { target: '/info.php', category: 'unknown', event_type: 'phpinfo_like' });
  assert.equal(classify('/info.php'), null, 'a generic info.php filename stays in the unclassified category');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/info.php' }).event_type, 'phpinfo_like');
  assert.equal(classify('/protected/config/main.php'), null, 'generic config/main.php is not a specific signature');
  for (const path of ['/vendor/SECRET', '/uploads/SECRET', '/.well-known/SECRET']) {
    assert.equal(classify(path), null);
    assert.equal(matchPath(path).event_type, 'unknown');
    assert.ok(!matchPath(path).target.includes('SECRET'));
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
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/.config/gcloud/application_default_credentials.json' }).event_type, 'gcp');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/staging/phpinfo.php' }).event_type, 'phpinfo');
  assert.equal(describeStoredEvent({ target: '/[unclassified]', path_hint: '/config/app/.env' }).event_type, 'env');
  assert.equal(classify('/users/alice@example.com/.env').target, '/users/alice@example.com/.env');
  assert.equal(classify('/.config/gcloud/alice@example.com').target, '/.config/gcloud/…');
  assert.equal(describeStoredEvent({ target: '/.env' }).classification_basis, 'canonical_target');
});

test('every subtype has an English label and Russian translation without exploit-success claims', () => {
  for (const label of Object.values(EVENT_LABELS)) {
    assert.equal(typeof messages[label], 'string', label);
    assert.doesNotMatch(label, /confirmed attack|successful|exploited/i);
  }
});

test('new PHPUnit requests are classified before unknown handling and retain the full path', async () => {
  let queries;
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries = s; } };
  const response = await middleware({ request: new Request('https://example.test/vendor/phpunit/PATH_SECRET?token=QUERY_SECRET'), env: { DB: db }, next() { assert.fail('recognized probe must not fall through'); } });
  assert.equal(response.status, 404);
  assert.equal(queries.length, 6);
  const insert = queries.find(query => query.sql.startsWith('INSERT INTO events'));
  assert.equal(insert.args[2], '/vendor/phpunit/…');
  assert.equal(insert.args[7], '/vendor/phpunit/PATH_SECRET');
  assert.ok(!JSON.stringify(queries).includes('QUERY_SECRET'));
});

test('selected observed paths are categorized at collection time, not charged as unknown', async () => {
  for (const [path, category] of [
    ['/v3/api-docs', 'api'],
    ['/.well-known/openid-configuration', 'api'],
    ['/config/database.php', 'config'],
    ['/application/config/database.php', 'config'],
    ['/system/application/config/database.php', 'config'],
    ['/sites/default/settings.local.php', 'config'],
    ['/env.json', 'config'],
    ['/.pypirc', 'secrets'],
    ['/.npmrc', 'secrets'],
    ['/.git-credentials', 'secrets'],
    ['/package.json', 'files'],
    ['/manifest.json', 'files']
  ]) {
    let queries;
    const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(s) { queries = s; } };
    const response = await middleware({ request: new Request('https://example.test' + path), env: { DB: db }, next() { assert.fail('known probe must not fall through'); } });
    assert.equal(response.status, 404, path);
    const insert = queries.find(query => query.sql.startsWith('INSERT INTO events'));
    assert.ok(insert, path);
    assert.equal(insert.args[1], category, path);
    assert.equal(insert.args[2], path, path);
    assert.equal(insert.args[7], path, path);
  }
});

test('public API supplies precise event types while preserving historical category/statistics', async () => {
  const event = { category: 'unknown', target: '/[unclassified]', path_hint: '/vendor/phpunit/…' };
  const db = { prepare() { return { bind() { return {}; } }; }, async batch() { return [{ results: [event] }, { results: [{ total: 1, secrets: 0 }] }, { results: [] }, { results: [] }, { results: [] }, { results: [{ count: 0 }] }, { results: [{ total: 42, started_at: 1796428800 }] }]; } };
  const response = await api({ request: new Request('https://example.test/api/events'), env: { DB: db } });
  const data = await response.json();
  assert.equal(data.events[0].event_type, 'phpunit');
  assert.equal(data.events[0].category, 'unknown');
  assert.equal(data.stats.total, 1);
  assert.equal(data.stats.secrets, 0);
  assert.equal(data.lifetimeTotal, 42);
  assert.equal(data.lifetimeStartedAt, 1796428800);
});
