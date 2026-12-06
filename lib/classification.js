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
  env: 'Environment file probe', git: 'Repository exposure probe',
  admin: 'Admin panel discovery', phpmyadmin: 'phpMyAdmin discovery',
  backup: 'Backup file probe', config: 'Configuration file probe',
  server_status: 'Server status probe', server_info: 'Server information probe',
  actuator_health: 'Actuator health probe', actuator_env: 'Actuator environment probe',
  actuator: 'Spring Boot Actuator probe', jenkins: 'Jenkins discovery',
  api_spec: 'API specification discovery', swagger: 'Swagger UI discovery',
  phpunit: 'PHPUnit probe', aws: 'AWS configuration probe', ssh: 'SSH files probe',
  exchange: 'Exchange endpoint discovery', solr: 'Solr discovery',
  cgi: 'CGI endpoint probe', router: 'Router administration probe',
  unknown: 'Unclassified request'
};
const exact = [
  ['/xmlrpc.php', 'cms', 'wordpress'], ['/user/login', 'cms', 'drupal_login'],
  ['/actuator/health', 'services', 'actuator_health'], ['/actuator/env', 'services', 'actuator_env'],
  ['/server-info', 'services', 'server_info'], ['/jenkins/login', 'services', 'jenkins'],
  ['/swagger.json', 'api', 'api_spec'], ['/openapi.json', 'api', 'api_spec'], ['/api-docs', 'api', 'api_spec'],
  ['/swagger-ui/index.html', 'api', 'swagger'],
  ['/config.json', 'config', 'config'], ['/application.yml', 'config', 'config'],
  ['/docker-compose.yml', 'config', 'config'], ['/web.config', 'config', 'config'],
  ['/backup.sql', 'files', 'backup'], ['/database.sql', 'files', 'backup'], ['/www.zip', 'files', 'backup'],
  ['/backup.zip', 'files', 'backup'], ['/dump.sql', 'files', 'backup'], ['/config.php', 'files', 'config'],
  ['/server-status', 'files', 'server_status']
];
export const EXACT_DECOYS = Object.fromEntries(exact.map(([path, category]) => [path, category]));
// More specific prefixes precede generic ones. Matches require segment boundaries.
const families = [
  ['/vendor/phpunit', 'services', 'phpunit'], ['/phpunit', 'services', 'phpunit'],
  ['/wp-login.php', 'cms', 'wordpress'], ['/wp-admin', 'cms', 'wordpress'],
  ['/wp-content', 'cms', 'wordpress'], ['/wp-includes', 'cms', 'wordpress'],
  ['/.env', 'secrets', 'env'], ['/.git', 'secrets', 'git', '/.git/config'],
  ['/.aws', 'secrets', 'aws'], ['/.ssh', 'secrets', 'ssh'],
  ['/admin', 'login', 'admin'], ['/administrator', 'login', 'admin'],
  ['/phpmyadmin', 'login', 'phpmyadmin'], ['/manager', 'login', 'admin'],
  ['/actuator', 'services', 'actuator'], ['/jenkins', 'services', 'jenkins'],
  ['/autodiscover', 'services', 'exchange'], ['/owa', 'services', 'exchange'], ['/ecp', 'services', 'exchange'],
  ['/solr', 'services', 'solr'], ['/cgi-bin', 'services', 'cgi'], ['/boaform', 'login', 'router'],
  // These broad directories do not identify a service. Keep them unclassified.
  ['/.well-known', 'unknown', 'unknown'], ['/vendor', 'unknown', 'unknown'], ['/uploads', 'unknown', 'unknown']
];
function familyTarget(prefix, override) {
  if (override) return override;
  if (['/.env', '/wp-login.php', '/wp-admin', '/admin', '/administrator', '/phpmyadmin', '/manager'].includes(prefix)) return prefix;
  return prefix + '/…';
}
export function matchPath(path) {
  if (typeof path !== 'string') return null;
  const p = path.toLowerCase().replace(/\/+$/, '') || '/';
  // Conservative filename signatures, at any directory depth. Preserve the
  // processed path; never classify arbitrary .zip/.json files or generic directories.
  const filename = p.split('/').pop();
  const backup = /^(?:(?:backup|database|dump)(?:\.sql)?\.(?:zip|gz|tgz|bak|old)|(?:backup|database|dump)\.sql(?:\.gz)?|(?:config\.php|wp-config\.php|web\.config|config\.json)\.(?:bak|old|backup|save))$/i.test(filename);
  const configuration = /^(?:wp-config\.php|configuration\.php|settings\.php|application\.(?:yml|yaml|properties)|appsettings(?:\.production)?\.json|docker-compose\.ya?ml)$/i.test(filename);
  // Existing canonical entries retain their established categories.
  const entry = exact.find(([target]) => target === p);
  if (entry) return { target: entry[0], category: entry[1], event_type: entry[2] };
  if (backup || configuration) return { target: sanitizePublicPath(path), category: backup ? 'files' : 'config', event_type: backup ? 'backup' : 'config' };
  for (const [prefix, category, event_type, override] of families) {
    const dottedSecret = ['/.env', '/.git'].includes(prefix) && p.startsWith(prefix + '.');
    if (p === prefix || p.startsWith(prefix + '/') || dottedSecret) {
      return { target: familyTarget(prefix, override), category, event_type };
    }
  }
  return null;
}
export function classify(path) {
  const match = matchPath(path);
  return match && match.category !== 'unknown' ? { category: match.category, target: match.target } : null;
}
export function pathHint(path) {
  return matchPath(path)?.target || '/[redacted]';
}
export function describeStoredEvent(event) {
  // Inspect only stored safe hints/canonical targets, never invent lost URL suffixes.
  const hint = event.path_hint && !['/[redacted]', '/[unclassified]'].includes(event.path_hint) ? event.path_hint : null;
  const match = matchPath(hint || event.target);
  return { ...event, event_type: match?.event_type || 'unknown', classification_basis: match ? (hint ? 'stored_pattern' : 'canonical_target') : 'unavailable' };
}
