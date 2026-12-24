import { RETENTION, json } from '../../lib/honeypot.js';
import { openSealed, matchesSecret, revealConfigured } from '../../lib/seal.js';
// Operator-only lookup for events whose path could not be published safely.
// Only POST is accepted, the secret is compared on the server, and the response
// is never cached or indexed.
export async function onRequest({ request, env }) {
  // A deployment without a reveal key behaves as if the feature does not exist,
  // so the endpoint cannot even be probed for its existence.
  if (!revealConfigured(env)) return json({ error: 'Not found' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.DB) return json({ error: 'D1 storage is not configured' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request' }, 400); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: 'Invalid request' }, 400);
  if (!matchesSecret(body?.secret, env.REVEAL_SECRET)) return json({ error: 'Not authorised' }, 403);
  try {
    const row = await env.DB.prepare('SELECT sealed_path FROM events WHERE id = ? AND created_at >= ?').bind(id, Math.floor(Date.now() / 1000) - RETENTION).first();
    const sealed = row?.sealed_path;
    if (!sealed) return json({ error: 'Nothing to reveal for this event' }, 404);
    const path = await openSealed(sealed, env);
    if (!path) return json({ error: 'Nothing to reveal for this event' }, 404);
    return json({ id, path });
  } catch { return json({ error: 'Event log is temporarily unavailable' }, 503); }
}
