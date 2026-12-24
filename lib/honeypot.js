export const RETENTION = 7 * 86400;
export const DAILY_LIMIT = 5000;
export const UNKNOWN_LIMIT = 250;
export { classify, EXACT_DECOYS } from './classification.js';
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
  // The sealed column is optional: deployments without an operator key, or a
  // database still on migration 0005, never mention it at all.
  const sealed = event.sealed_path ?? null;
  const columns = 'created_at,category,target,method,country,masked_ip,source_id,path_hint,client' + (sealed ? ',sealed_path' : '');
  const values = [now, event.category, unknown ? '/[unclassified]' : event.target, event.method, event.country, event.masked_ip ?? null, event.source_id ?? null, event.path_hint ?? null, event.client ?? null];
  if (sealed) values.push(sealed);
  values.push(day, DAILY_LIMIT, unknown ? 1 : 0, key, UNKNOWN_LIMIT);
  statements.push(db.prepare('INSERT INTO events(' + columns + ') SELECT ' + Array(values.length - 5).fill('?').join(',') + ' WHERE (SELECT count FROM budgets WHERE day=?) <= ? AND (? = 0 OR (SELECT count FROM budgets WHERE day=?) <= ?)').bind(...values));
  // Keep the current UTC month and eleven preceding months. Cleanup is activity-driven.
  const oldestMonth = new Date(Date.UTC(new Date(now * 1000).getUTCFullYear(), new Date(now * 1000).getUTCMonth() - 11, 1)).toISOString().slice(0, 10);
  statements.push(db.prepare('DELETE FROM daily_categories WHERE day < ?').bind(oldestMonth));
  statements.push(db.prepare('DELETE FROM daily_history WHERE day < ?').bind(oldestMonth));
  await db.batch(statements);
}
export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
