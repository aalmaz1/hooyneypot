import { sanitizePublicPath } from './path-sanitizer.js';
// One fixed-vocabulary catalogue for collection, safe path hints and API/UI labels.
// Labels describe endpoint probes, not intent, vulnerability or successful exploitation.
export const CATEGORY_LABELS = {
  secrets: 'Secret probes', cms: 'CMS probes', login: 'Login panel',
  files: 'File probes', services: 'Service discovery', api: 'API discovery',
  config: 'Configuration probes', unknown: 'Unclassified request'
};
export const EVENT_LABELS = {
  wordpress: 'WordPress discovery', drupal_login: 'CMS login discovery',
  env: 'Environment file probe', env_like: 'Generic env-like path',
  phpinfo_like: 'Generic PHP info-like path', git: 'Repository exposure probe',
  admin: 'Admin panel discovery', phpmyadmin: 'phpMyAdmin discovery',
  backup: 'Backup file probe', config: 'Configuration file probe',
  server_status: 'Server status probe', server_info: 'Server information probe',
  actuator_health: 'Actuator health probe', actuator_env: 'Actuator environment probe',
  actuator: 'Spring Boot Actuator probe', jenkins: 'Jenkins discovery',
  api_spec: 'API specification discovery', swagger: 'Swagger UI discovery', oidc: 'OpenID Connect discovery',
  manifest: 'Dependency manifest probe',
  web_manifest: 'Web app manifest request', vite_manifest: 'Vite build manifest request',
  phpunit: 'PHPUnit probe', phpinfo: 'PHP info probe',
  aws: 'AWS configuration probe', gcp: 'GCP/Firebase credentials probe', ssh: 'SSH files probe',
  pypirc: 'Pip configuration probe', npmrc: 'NPM configuration probe', netrc: 'Netrc credentials probe',
  git_credentials: 'Git credentials probe', gitconfig: 'Git configuration probe',
  exchange: 'Exchange endpoint discovery', solr: 'Solr discovery',
  cgi: 'CGI endpoint probe', router: 'Router administration probe',
  htpasswd: 'Htpasswd credentials probe', pgpass: 'PostgreSQL password file probe', s3cfg: 'S3 configuration probe',
  vault_token: 'Vault token probe', dev_vars: 'Local secrets file probe', credentials: 'Credentials file probe',
  terraform: 'Terraform state probe', svn: 'Subversion exposure probe', ds_store: 'macOS metadata file probe',
  aspnet_debug: 'ASP.NET debug endpoint probe',
  unknown: 'Unclassified request'
};
const exact = [
  ['/xmlrpc.php', 'cms', 'wordpress'], ['/user/login', 'cms', 'drupal_login'],
  ['/actuator/health', 'services', 'actuator_health'], ['/actuator/env', 'services', 'actuator_env'],
  ['/server-info', 'services', 'server_info'], ['/server-info.php', 'services', 'server_info'], ['/jenkins/login', 'services', 'jenkins'],
  ['/swagger.json', 'api', 'api_spec'], ['/openapi.json', 'api', 'api_spec'], ['/api-docs', 'api', 'api_spec'],
  ['/v2/api-docs', 'api', 'api_spec'], ['/v3/api-docs', 'api', 'api_spec'], ['/swagger/v1/swagger.json', 'api', 'api_spec'],
  ['/api-docs.json', 'api', 'api_spec'], ['/swagger-config.json', 'api', 'swagger'],
  ['/swagger-ui/index.html', 'api', 'swagger'], ['/swagger-ui/swagger-config', 'api', 'swagger'],
  ['/.well-known/openid-configuration', 'api', 'oidc'],
  ['/config/database.php', 'config', 'config'], ['/config/parameters.yml', 'config', 'config'], ['/app/config/parameters.yml', 'config', 'config'],
  ['/package.json', 'files', 'manifest'], ['/composer.json', 'files', 'manifest'],
  ['/env.json', 'config', 'config'], ['/runtime-config.json', 'config', 'config'], ['/firebase-config.json', 'config', 'config'],
  ['/manifest.json', 'files', 'web_manifest'], ['/.vite/manifest.json', 'files', 'vite_manifest'],
  ['/config.json', 'config', 'config'], ['/application.yml', 'config', 'config'],
  ['/docker-compose.yml', 'config', 'config'], ['/web.config', 'config', 'config'],
  ['/backup.sql', 'files', 'backup'], ['/database.sql', 'files', 'backup'], ['/www.zip', 'files', 'backup'],
  ['/backup.zip', 'files', 'backup'], ['/dump.sql', 'files', 'backup'], ['/config.php', 'files', 'config'],
  ['/server-status', 'files', 'server_status'], ['/server-status.php', 'files', 'server_status'],
  ['/elmah.axd', 'services', 'aspnet_debug'], ['/trace.axd', 'services', 'aspnet_debug']
];
export const EXACT_DECOYS = Object.fromEntries(exact.map(([path, category]) => [path, category]));
// More specific prefixes precede generic ones. Matches require segment boundaries.
const families = [
  ['/vendor/phpunit', 'services', 'phpunit'], ['/phpunit', 'services', 'phpunit'],
  ['/wp-login.php', 'cms', 'wordpress'], ['/wp-admin', 'cms', 'wordpress'],
  ['/wp-content', 'cms', 'wordpress'], ['/wp-includes', 'cms', 'wordpress'],
  ['/.env', 'secrets', 'env'], ['/.git', 'secrets', 'git', '/.git/config'],
  ['/.aws', 'secrets', 'aws'], ['/.config/gcloud', 'secrets', 'gcp'], ['/.ssh', 'secrets', 'ssh'],
  ['/admin', 'login', 'admin'], ['/administrator', 'login', 'admin'],
  ['/phpmyadmin', 'login', 'phpmyadmin'], ['/manager', 'login', 'admin'],
  ['/actuator', 'services', 'actuator'], ['/jenkins', 'services', 'jenkins'],
  ['/autodiscover', 'services', 'exchange'], ['/owa', 'services', 'exchange'], ['/ecp', 'services', 'exchange'],
  ['/solr', 'services', 'solr'], ['/cgi-bin', 'services', 'cgi'], ['/boaform', 'login', 'router'],
  // These broad directories do not identify a service. Keep them unclassified.
  ['/.svn', 'secrets', 'svn'],
  ['/.well-known', 'unknown', 'unknown'], ['/vendor', 'unknown', 'unknown'], ['/uploads', 'unknown', 'unknown']
];
function familyTarget(prefix, override) {
  if (override) return override;
  if (['/.env', '/wp-login.php', '/wp-admin', '/admin', '/administrator', '/phpmyadmin', '/manager'].includes(prefix)) return prefix;
  return prefix + '/…';
}
// Map (not object) so prototype keys such as "constructor" cannot match.
const credentialFiles = new Map([
  ['.htpasswd', ['secrets', 'htpasswd']], ['.pgpass', ['secrets', 'pgpass']], ['.s3cfg', ['secrets', 's3cfg']],
  ['.vault-token', ['secrets', 'vault_token']], ['.dev.vars', ['secrets', 'dev_vars']],
  ['credentials.json', ['secrets', 'credentials']], ['terraform.tfstate', ['secrets', 'terraform']],
  ['id_rsa', ['secrets', 'ssh']], ['id_dsa', ['secrets', 'ssh']], ['id_ecdsa', ['secrets', 'ssh']], ['id_ed25519', ['secrets', 'ssh']],
  ['.ds_store', ['files', 'ds_store']]
]);

export function matchPath(path) {
  if (typeof path !== 'string') return null;
  const p = path.toLowerCase().replace(/\/+$/, '') || '/';
  // Conservative filename signatures, at any directory depth. Preserve the
  // complete requested path; never classify arbitrary .zip/.json files or
  // generic directories.
  const filename = p.split('/').pop();
  const backup = /^(?:(?:backup|database|dump|db)(?:\.sql)?\.(?:zip|gz|tgz|bak|old)|(?:backup|database|dump|db)\.sql(?:\.gz)?|(?:config\.php|wp-config\.php|web\.config|config\.json)\.(?:bak|old|backup|save))$/i.test(filename);
  const configuration = /^(?:wp-config\.php|configuration\.php|settings(?:\.local)?\.php|application\.(?:yml|yaml|properties)|appsettings(?:\.production)?\.json|docker-compose\.ya?ml|config\.ya?ml|sftp-config\.json|(?:netlify|fly|railway)\.toml|\.htaccess)$/i.test(filename);
  // Existing canonical entries retain their established categories.
  const entry = exact.find(([target]) => target === p);
  if (entry) return { target: entry[0], category: entry[1], event_type: entry[2] };
  // A bare /env is only an env-like endpoint pattern, not evidence of a file probe.
  if (p === '/env') return { target: '/env', category: 'unknown', event_type: 'env_like' };
  if (/(?:^|\/)config\/database\.php$/i.test(p)) return { target: sanitizePublicPath(path), category: 'config', event_type: 'config' };
  if (backup || configuration) return { target: sanitizePublicPath(path), category: backup ? 'files' : 'config', event_type: backup ? 'backup' : 'config' };
  let unknownFamily = null;
  for (const [prefix, category, event_type, override] of families) {
    const dottedSecret = ['/.env', '/.git'].includes(prefix) && p.startsWith(prefix + '.');
    if (p === prefix || p.startsWith(prefix + '/') || dottedSecret) {
      const hit = { target: familyTarget(prefix, override), category, event_type };
      if (category !== 'unknown') return hit;
      unknownFamily ??= hit;
    }
  }
  const nestedEnv = /^\.env(?:\.[a-z0-9_-]+){0,2}~?$/i.test(filename);
  const gcp = /^(?:application_default_credentials|firebase-adminsdk|firebase-key|google-credentials|google-key|gcp-credentials|gcp-key|gcp-sa|service-account)\.json$/i.test(filename);
  const phpinfo = /^(?:(?:_|old_)?phpinfo|php-info|phpversion)\.php(?:\.(?:bak|old|backup|save)|~)?$/i.test(filename) || p === '/phpinfo' || p === '/_profiler/phpinfo';
  if (filename === 'info.php') return { target: sanitizePublicPath(path), category: 'unknown', event_type: 'phpinfo_like' };
  if (nestedEnv) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'env' };
  if (gcp) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'gcp' };
  // Credential dotfiles observed in scanner traffic (/.pypirc, /.npmrc, /.netrc,
  // /.git-credentials, /.gitconfig) at any depth. Exact filename only: similar
  // strings such as /.pypirc-other or /pypirc stay unclassified.
  // Exact credential/state filenames observed in scanner traffic, at any depth.
  const credentialFile = credentialFiles.get(filename);
  if (credentialFile) return { target: sanitizePublicPath(path), category: credentialFile[0], event_type: credentialFile[1] };
  if (/^\.pypirc$/i.test(filename)) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'pypirc' };
  if (/^\.npmrc$/i.test(filename)) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'npmrc' };
  if (/^\.netrc$/i.test(filename)) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'netrc' };
  if (/^\.git-credentials$/i.test(filename)) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'git_credentials' };
  if (/^\.gitconfig$/i.test(filename)) return { target: sanitizePublicPath(path), category: 'secrets', event_type: 'gitconfig' };
  if (phpinfo) return { target: sanitizePublicPath(path), category: 'services', event_type: 'phpinfo' };
  return unknownFamily;
}
export function classify(path) {
  const match = matchPath(path);
  return match && match.category !== 'unknown' ? { category: match.category, target: match.target } : null;
}
export function describeStoredEvent(event) {
  // Inspect stored full paths/canonical targets, never invent lost URL suffixes.
  const hint = event.path_hint && !['/[redacted]', '/[unclassified]'].includes(event.path_hint) ? event.path_hint : null;
  const match = matchPath(hint || event.target);
  return { ...event, event_type: match?.event_type || 'unknown', classification_basis: match ? (hint ? 'stored_pattern' : 'canonical_target') : 'unavailable' };
}
