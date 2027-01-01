import { describeStoredEvent } from '../../lib/classification.js';
import { json, RETENTION, DAILY_LIMIT, UNKNOWN_LIMIT } from '../../lib/honeypot.js';
import { openSealed } from '../../lib/seal.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.DB) return json({ error: 'D1 storage is not configured' }, 503);
  const now = Math.floor(Date.now() / 1000);
  const publicPath = "COALESCE(NULLIF(path_hint,''),target)";
  const unavailablePaths = "('/[unclassified]','/[redacted]')";
  const makeBatch = (includeSealed) => {
    const eventColumns = 'id,created_at,category,target,method,country,masked_ip,source_id,path_hint,client' + (includeSealed ? ',sealed_path' : '');
    return env.DB.batch([
      env.DB.prepare(`SELECT ${eventColumns} FROM events WHERE created_at >= ? ORDER BY id DESC LIMIT 80`).bind(now - RETENTION),
      env.DB.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT CASE WHEN country != \'XX\' THEN country END) AS countries, SUM(CASE WHEN category = \'secrets\' THEN 1 ELSE 0 END) AS secrets FROM events WHERE created_at >= ?').bind(now - 86400),
      env.DB.prepare('SELECT CAST(created_at / 3600 AS INTEGER) * 3600 AS hour, COUNT(*) AS count FROM events WHERE created_at >= ? GROUP BY hour ORDER BY hour').bind(now - 86400),
      env.DB.prepare(`SELECT ${publicPath} AS target, COUNT(*) AS count FROM events WHERE created_at >= ? AND ${publicPath} NOT IN ${unavailablePaths} GROUP BY ${publicPath} ORDER BY count DESC, target ASC LIMIT 5`).bind(now - 86400),
      env.DB.prepare('SELECT day,count FROM budgets WHERE day IN (?,?)').bind(new Date(now * 1000).toISOString().slice(0, 10), new Date(now * 1000).toISOString().slice(0, 10) + ':unknown'),
      env.DB.prepare(`SELECT COUNT(*) AS count FROM events WHERE created_at >= ? AND ${publicPath} IN ${unavailablePaths}`).bind(now - 86400),
      env.DB.prepare('SELECT lifetime_total.total,history_meta.started_at FROM lifetime_total JOIN history_meta ON history_meta.id=1 WHERE lifetime_total.id=1')
    ]);
  };
  try {
    let results;
    // Migration 0006 is optional for older databases. New events never need
    // sealed_path; it is read only to recover rows recorded by the old masker.
    try { results = await makeBatch(true); }
    catch { results = await makeBatch(false); }
    const today = new Date(now * 1000).toISOString().slice(0, 10);
    const budgets = results[4].results || [];
    const globalCount = budgets.find(row => row.day === today)?.count || 0;
    const unknownCount = budgets.find(row => row.day === today + ':unknown')?.count || 0;
    const lifetime = results[6].results?.[0];
    if (!lifetime) throw new Error('Lifetime total not initialized');
    const events = await Promise.all((results[0].results || []).map(async row => {
      // Never return the ciphertext itself. If an old row has a sealed copy,
      // decrypt it with the deployment key and publish the resulting path just
      // like a newly stored full path. REVEAL_SECRET is no longer involved.
      const { sealed_path: sealedPath, ...storedRow } = row;
      let event = describeStoredEvent(storedRow);
      if (sealedPath) {
        const fullPath = await openSealed(sealedPath, env);
        if (fullPath) event = describeStoredEvent({ ...storedRow, path_hint: fullPath });
      }
      return event;
    }));
    return json({ events, stats: results[1].results[0], hours: results[2].results, targets: results[3].results, unavailablePathCount: Number(results[5]?.results?.[0]?.count || 0), limited: globalCount > DAILY_LIMIT, unknownLimited: unknownCount > UNKNOWN_LIMIT, lifetimeTotal: Number(lifetime.total), lifetimeStartedAt: Number(lifetime.started_at), updatedAt: now });
  } catch { return json({ error: 'Event log is temporarily unavailable' }, 503); }
}
