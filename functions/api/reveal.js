import { RETENTION, json } from '../../lib/honeypot.js';
import { openSealed } from '../../lib/seal.js';

const UNAVAILABLE_PATHS = new Set(['/[redacted]', '/[unclassified]']);

// Compatibility endpoint for old clients. Full paths are public now, so a
// secret is neither required nor checked; an old secret field is ignored.
// Sealed_path is still read for rows written by the previous masking version,
// and is decrypted with REVEAL_KEY when that key is available.
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.DB) return json({ error: 'D1 storage is not configured' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request' }, 400); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: 'Invalid request' }, 400);
  const since = Math.floor(Date.now() / 1000) - RETENTION;
  try {
    let row;
    try {
      row = await env.DB.prepare('SELECT sealed_path,path_hint,target FROM events WHERE id = ? AND created_at >= ?').bind(id, since).first();
    } catch {
      // Database still on migration 0005: no sealed column.
      row = await env.DB.prepare('SELECT path_hint,target FROM events WHERE id = ? AND created_at >= ?').bind(id, since).first();
    }
    if (!row) return json({ error: 'Nothing to reveal for this event' }, 404);
    if (row.sealed_path) {
      const path = await openSealed(row.sealed_path, env);
      if (path?.startsWith('/')) return json({ id, path });
    }
    const stored = row.path_hint || row.target;
    if (typeof stored === 'string' && stored.startsWith('/') && !UNAVAILABLE_PATHS.has(stored)) {
      return json({ id, path: stored });
    }
    return json({ error: 'Nothing to reveal for this event' }, 404);
  } catch { return json({ error: 'Event log is temporarily unavailable' }, 503); }
}
