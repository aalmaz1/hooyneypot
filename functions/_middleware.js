import { clientFamily } from '../lib/client.js';
import { sanitizePublicPath, normalizePathForClassification } from '../lib/path-sanitizer.js';
import { publicSource } from '../lib/diagnostics.js';
import { sealPath } from '../lib/seal.js';
import { classify, isUnknownCandidate, record } from '../lib/honeypot.js';
export async function onRequest(context) {
  const { request, env } = context;
  const path = new URL(request.url).pathname;
  // Percent-encoded paths are decoded for the public hint; classify against the
  // same normalized value so encoded known probes do not consume the 250/day
  // unknown sub-budget. The normalized value is never stored or published.
  const matchablePath = normalizePathForClassification(path) ?? path;
  let trap = classify(matchablePath);
  let fallback;
  if (!trap) {
    fallback = await context.next();
    if (!(fallback instanceof Response) || fallback.status !== 404 || !isUnknownCandidate(matchablePath)) return fallback;
    trap = { category: 'unknown', target: '/[unclassified]' };
  }
  // IP is used transiently for masking/HMAC; raw addresses and original unknown paths are never persisted.
  const method = ['GET', 'POST', 'HEAD', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'].includes(request.method) ? request.method : 'OTHER';
  const country = /^[A-Z]{2}$/.test(request.cf?.country || '') ? request.cf.country : 'XX';
  if (env.DB) {
    try {
      const source = await publicSource(request, env.SOURCE_HASH_KEY);
      const pathHint = trap.category === 'unknown' ? sanitizePublicPath(path) : trap.target;
      // If masking had to drop a segment, keep an encrypted copy so the operator
      // can check whether the masker was too strict. Nothing is sealed unless
      // REVEAL_KEY and REVEAL_SECRET are configured; the column is never public.
      const sealed = pathHint.includes('[redacted]') ? await sealPath(path, env) : null;
      const store = (sealedPath) => record(env.DB, { ...trap, method, country, client: clientFamily(request.headers.get('User-Agent')), ...source, path_hint: pathHint, sealed_path: sealedPath });
      try { await store(sealed); }
      catch (error) {
        // A database still on migration 0005 rejects the sealed column. Losing the
        // event would be worse than losing the operator copy, so retry without it.
        if (!sealed) throw error;
        await store(null);
      }
    }
    catch { console.error('Event storage unavailable'); }
  }
  if (fallback) return fallback;
  return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
