export const RETENTION = 7 * 86400;
export const DAILY_LIMIT = 5000;
export const UNKNOWN_LIMIT = 250;
// Fixed canonical targets only: never persist arbitrary path fragments.
export const EXACT_DECOYS = {
  '/xmlrpc.php': 'cms', '/user/login': 'cms',
  '/actuator/health': 'services', '/actuator/env': 'services',
  '/server-info': 'services', '/jenkins/login': 'services',
  '/swagger.json': 'api', '/openapi.json': 'api', '/api-docs': 'api',
  '/swagger-ui/index.html': 'api',
  '/config.json': 'config', '/application.yml': 'config',
  '/docker-compose.yml': 'config', '/web.config': 'config',
  '/backup.sql': 'files', '/database.sql': 'files', '/www.zip': 'files',
  '/backup.zip': 'files', '/dump.sql': 'files', '/config.php': 'files',
  '/server-status': 'files'
};
export function classify(path) {
  const p = path.toLowerCase().replace(/\/+$/, '') || '/';
  if (/^\/(wp-login\.php|wp-admin)(\/|$)/.test(p)) return { category: 'cms', target: p.startsWith('/wp-admin') ? '/wp-admin' : '/wp-login.php' };
  if (/^\/\.(env|git)([./]|$)/.test(p)) return { category: 'secrets', target: p.startsWith('/.git') ? '/.git/config' : '/.env' };
  if (/^\/(admin|administrator|phpmyadmin|manager)(\/|$)/.test(p)) return { category: 'login', target: '/' + p.split('/')[1] };
  return EXACT_DECOYS[p] ? { category: EXACT_DECOYS[p], target: p } : null;
}
export function isUnknownCandidate(path) {
  // Exclude real content, API calls and ordinary asset misses, even with suffixes.
  if (/^\/(?:api|experiment|decoys)(?:[/.]|$)/i.test(path)) return false;
  if (/^\/(?:index\.html|404\.html|robots\.txt|sitemap\.xml|favicon\.ico)$/i.test(path)) return false;
  if (/\.(?:css|js|map|png|jpe?g|svg|gif|webp|ico|woff2?|ttf|webmanifest|txt|xml)$/i.test(path)) return false;
  return path !== '/';
}
export async function record(db, event, now = Math.floor(Date.now() / 1000)) {
  const day = new Date(now * 1000).toISOString().slice(0, 10);
  const unknown = event.category === 'unknown';
  const key = day + ':unknown';
  const statements = [
    db.prepare('DELETE FROM events WHERE created_at < ?').bind(now - RETENTION),
    db.prepare('DELETE FROM budgets WHERE day < ?').bind(day)
  ];
  if (unknown) statements.push(db.prepare('INSERT INTO budgets(day,count) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count < ?').bind(key, UNKNOWN_LIMIT + 1));
  statements.push(db.prepare('INSERT INTO budgets(day,count) SELECT ?,1 WHERE ? = 0 OR (SELECT count FROM budgets WHERE day=?) <= ? ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count < ?').bind(day, unknown ? 1 : 0, key, UNKNOWN_LIMIT, DAILY_LIMIT + 1));
  statements.push(db.prepare('INSERT INTO events(created_at,category,target,method,country,masked_ip,source_id,path_hint) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count FROM budgets WHERE day=?) <= ? AND (? = 0 OR (SELECT count FROM budgets WHERE day=?) <= ?)').bind(now, event.category, unknown ? '/[unclassified]' : event.target, event.method, event.country, event.masked_ip ?? null, event.source_id ?? null, event.path_hint ?? null, day, DAILY_LIMIT, unknown ? 1 : 0, key, UNKNOWN_LIMIT));
  await db.batch(statements);
}
export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
