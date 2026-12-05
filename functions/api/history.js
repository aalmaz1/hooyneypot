import { json } from '../../lib/honeypot.js';
export function monthWindow(now = new Date()) {
  const current = now.toISOString().slice(0, 7);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)).toISOString().slice(0, 7);
  return { current, first };
}
export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const { current, first } = monthWindow();
  const month = new URL(request.url).searchParams.get('month') || current;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < first || month > current) return json({ error: 'Month outside available window' }, 400);
  if (!env.DB) return json({ error: 'History unavailable' }, 503);
  try {
    const results = await env.DB.batch([
      env.DB.prepare('SELECT started_at FROM history_meta WHERE id=1'),
      env.DB.prepare('SELECT day,global_limited,unknown_limited FROM daily_history WHERE day >= ? AND day <= ? ORDER BY day').bind(month + '-01', month + '-31'),
      env.DB.prepare('SELECT day,category,count FROM daily_categories WHERE day >= ? AND day <= ? ORDER BY day,category').bind(month + '-01', month + '-31')
    ]);
    if (!results[0].results.length) throw new Error('Missing metadata');
    return json({ month, firstMonth: first, currentMonth: current, startedAt: results[0].results[0].started_at, days: results[1].results, counts: results[2].results, updatedAt: Math.floor(Date.now() / 1000) });
  } catch { return json({ error: 'History temporarily unavailable' }, 503); }
}
