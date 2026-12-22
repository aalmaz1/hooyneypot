import { describeStoredEvent } from '../../lib/classification.js';
import { json, RETENTION, DAILY_LIMIT, UNKNOWN_LIMIT } from '../../lib/honeypot.js';
export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.DB) return json({ error: 'D1 storage is not configured' }, 503);
  const now = Math.floor(Date.now() / 1000);
  try {
    const publicPath = "COALESCE(NULLIF(path_hint,''),target)";
    const unavailablePaths = "('/[unclassified]','/[redacted]')";
    const results = await env.DB.batch([
      env.DB.prepare('SELECT id,created_at,category,target,method,country,masked_ip,source_id,path_hint,client FROM events WHERE created_at >= ? ORDER BY id DESC LIMIT 80').bind(now - RETENTION),
      env.DB.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT CASE WHEN country != \'XX\' THEN country END) AS countries, SUM(CASE WHEN category = \'secrets\' THEN 1 ELSE 0 END) AS secrets FROM events WHERE created_at >= ?').bind(now - 86400),
      env.DB.prepare('SELECT CAST(created_at / 3600 AS INTEGER) * 3600 AS hour, COUNT(*) AS count FROM events WHERE created_at >= ? GROUP BY hour ORDER BY hour').bind(now - 86400),
      env.DB.prepare(`SELECT ${publicPath} AS target, COUNT(*) AS count FROM events WHERE created_at >= ? AND ${publicPath} NOT IN ${unavailablePaths} GROUP BY ${publicPath} ORDER BY count DESC, target ASC LIMIT 5`).bind(now - 86400),
      env.DB.prepare('SELECT day,count FROM budgets WHERE day IN (?,?)').bind(new Date(now * 1000).toISOString().slice(0, 10), new Date(now * 1000).toISOString().slice(0, 10) + ':unknown'),
      env.DB.prepare(`SELECT COUNT(*) AS count FROM events WHERE created_at >= ? AND ${publicPath} IN ${unavailablePaths}`).bind(now - 86400),
      env.DB.prepare('SELECT lifetime_total.total,history_meta.started_at FROM lifetime_total JOIN history_meta ON history_meta.id=1 WHERE lifetime_total.id=1')
    ]);
    const today = new Date(now * 1000).toISOString().slice(0, 10);
    const budgets = results[4].results || [];
    const globalCount = budgets.find(row => row.day === today)?.count || 0;
    const unknownCount = budgets.find(row => row.day === today + ':unknown')?.count || 0;
    const lifetime = results[6].results?.[0];
    if (!lifetime) throw new Error('Lifetime total not initialized');
    return json({ events: results[0].results.map(describeStoredEvent), stats: results[1].results[0], hours: results[2].results, targets: results[3].results, unavailablePathCount: Number(results[5]?.results?.[0]?.count || 0), limited: globalCount > DAILY_LIMIT, unknownLimited: unknownCount > UNKNOWN_LIMIT, lifetimeTotal: Number(lifetime.total), lifetimeStartedAt: Number(lifetime.started_at), updatedAt: now });
  } catch { return json({ error: 'Event log is temporarily unavailable' }, 503); }
}
