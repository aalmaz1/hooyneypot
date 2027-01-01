import { clientFamily } from '../lib/client.js';
import { fullRequestPath, normalizePathForClassification } from '../lib/path-sanitizer.js';
import { publicSource } from '../lib/diagnostics.js';
import { classify, isUnknownCandidate, record } from '../lib/honeypot.js';
export async function onRequest(context) {
  const { request, env } = context;
  const path = new URL(request.url).pathname;
  // Percent-encoded paths are decoded for classification; the normalized
  // value is never stored or published. The public path is the full raw
  // requested path (query/fragment stripped), shown with no masking.
  const matchablePath = normalizePathForClassification(path) ?? path;
  let trap = classify(matchablePath);
  let fallback;
  if (!trap) {
    fallback = await context.next();
    if (!(fallback instanceof Response) || fallback.status !== 404 || !isUnknownCandidate(matchablePath)) return fallback;
    trap = { category: 'unknown', target: '/[unclassified]' };
  }
  // IP is used transiently for masking/HMAC; raw addresses are never persisted.
  // Store the complete requested path in path_hint for every category. The
  // canonical target remains available for classification and budgets, while
  // the dashboard can show the full path for known decoys and unknown requests
  // alike. No sealing and no operator secret: paths are public.
  const method = ['GET', 'POST', 'HEAD', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'].includes(request.method) ? request.method : 'OTHER';
  const country = /^[A-Z]{2}$/.test(request.cf?.country || '') ? request.cf.country : 'XX';
  if (env.DB) {
    try {
      const source = await publicSource(request, env.SOURCE_HASH_KEY);
      const pathHint = fullRequestPath(path) ?? path;
      await record(env.DB, { ...trap, method, country, client: clientFamily(request.headers.get('User-Agent')), ...source, path_hint: pathHint });
    }
    catch { console.error('Event storage unavailable'); }
  }
  if (fallback) return fallback;
  return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
