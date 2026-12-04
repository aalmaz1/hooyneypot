export const RETENTION = 7 * 86400;
export const DAILY_LIMIT = 5000;
// Only canonical targets are persisted, never arbitrary paths or query strings.
export function classify(path) {
  const p = path.toLowerCase().replace(/\/+$/, '') || '/';
  if (/^\/(wp-login\.php|wp-admin)(\/|$)/.test(p)) return { category: 'cms', target: p.startsWith('/wp-admin') ? '/wp-admin' : '/wp-login.php' };
  if (/^\/\.(env|git)([./]|$)/.test(p)) return { category: 'secrets', target: p.startsWith('/.git') ? '/.git/config' : '/.env' };
  if (/^\/(admin|administrator|phpmyadmin|manager)(\/|$)/.test(p)) return { category: 'login', target: '/' + p.split('/')[1] };
  if (/^\/(backup\.zip|dump\.sql|config\.php|server-status)$/.test(p)) return { category: 'files', target: p };
  return null;
}
export async function record(db, event, now = Math.floor(Date.now() / 1000)) {
  const day = new Date(now * 1000).toISOString().slice(0, 10);
  await db.batch([
    db.prepare('DELETE FROM events WHERE created_at < ?').bind(now - RETENTION),
    db.prepare('DELETE FROM budgets WHERE day < ?').bind(day),
    db.prepare('INSERT INTO budgets(day,count) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count < ?').bind(day, DAILY_LIMIT + 1),
    db.prepare('INSERT INTO events(created_at,category,target,method,country) SELECT ?,?,?,?,? WHERE (SELECT count FROM budgets WHERE day=?) <= ?').bind(now, event.category, event.target, event.method, event.country, day, DAILY_LIMIT)
  ]);
}
export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
