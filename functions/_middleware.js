import { classify, record } from '../lib/honeypot.js';
export async function onRequest(context) {
  const { request, env } = context;
  const trap = classify(new URL(request.url).pathname);
  if (!trap) return context.next();
  // Do not read request bodies, cookies, authorization, IPs or query strings.
  const method = ['GET', 'POST', 'HEAD', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'].includes(request.method) ? request.method : 'OTHER';
  const country = /^[A-Z]{2}$/.test(request.cf?.country || '') ? request.cf.country : 'XX';
  if (env.DB) {
    try { await record(env.DB, { ...trap, method, country }); }
    catch { console.error('Event storage unavailable'); }
  }
  return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
