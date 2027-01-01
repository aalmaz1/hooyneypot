// Best-effort canonical hints for endpoint classification. These are not the
// public event path: fullRequestPath below deliberately retains that path for
// the dashboard and API at the operator's request.
export const MAX_PUBLIC_PATH = 240;
const MAX_SEGMENTS = 12;
const MASKS = new Set(['[redacted]', '[email]', '[token]', '[id]', '[truncated]']);
const SENSITIVE_ROUTES = /^(?:reset(?:-password)?|password(?:-reset)?|passwd|token|tokens|access[-_]?token|refresh[-_]?token|secret|secrets|api[-_]?key|apikey|authorization|auth|bearer|keys?|credentials?|codes?|otp|login|verify|verification|activate|activation|invite|invitation|session|sessions|oauth|callback)$/i;
const PERSONAL_ROUTES = /^(?:users?|accounts?|profiles?|members?|customers?)$/i;
function decodeSegment(raw) {
  let value = raw;
  for (let i = 0; i < 3; i++) {
    if (!value.includes('%')) return value;
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    } catch { return null; }
  }
  return value.includes('%') ? null : value;
}
// Bounded, non-publishing normalization used only for endpoint matching. The
// canonical hint below decodes percent-escapes, so classification must see the
// same value; otherwise an encoded known probe is charged to the 250/day
// unknown sub-budget instead of the 5,000/day global budget. The normalized
// value is not stored or published as the event path; fullRequestPath below
// handles that separately. Unsafe decodings return null so the caller can fall
// back to the raw path for classification.
export function normalizePathForClassification(input) {
  if (typeof input !== 'string' || !input.startsWith('/') || input.length > 8192) return null;
  const rawSegments = input.split(/[?#]/, 1)[0].split('/').filter(Boolean);
  if (rawSegments.length > MAX_SEGMENTS) return null;
  const segments = [];
  for (const raw of rawSegments) {
    const decoded = decodeSegment(raw);
    if (decoded === null || /[\/\\?#\u0000-\u001f\u007f<>]/.test(decoded)) return null;
    segments.push(decoded);
  }
  return '/' + segments.join('/');
}
function cleanSegment(segment, redactPersonal) {
  if (MASKS.has(segment)) return segment;
  if (/@/.test(segment)) return '[email]';
  if (/[\/\\?#\u0000-\u001f\u007f<>]/.test(segment)) return '[redacted]';
  if (redactPersonal) return '[id]';
  if (segment.length > 64) return '[token]';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return '[id]';
  if (/^[a-f0-9]{16,}$/i.test(segment)) return '[token]';
  if (/\d{4,}/.test(segment) || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(segment)) return '[id]';
  if (/^(?:eyJ|gh[pousr]_|github_pat_|sk[-_]|AKIA|ASIA)/.test(segment)) return '[token]';
  if (/(?:password|passwd|secret|token|api[-_]?key|session)[=:_-].+/i.test(segment)) return '[token]';
  if (/^[A-Za-z0-9_-]{24,}$/.test(segment)) return '[token]';
  if (segment.length >= 16 && /[A-Za-z]/.test(segment) && /\d/.test(segment) && !/\.(?:php|html?|aspx?|jsp|json|ya?ml|zip|sql|bak|old|conf|ini)$/i.test(segment)) return '[token]';
  // No controls, bidi characters, HTML, separators, embedded query text or credentials.
  if (!/^[A-Za-z0-9._~-]+$/.test(segment) || segment === '.' || segment === '..') return '[redacted]';
  return segment;
}
export function sanitizePublicPath(input) {
  if (typeof input !== 'string' || !input.startsWith('/') || input.length > 8192) return '/[redacted]';
  const rawPath = input.split(/[?#]/, 1)[0];
  const rawSegments = rawPath.split('/').filter(Boolean);
  const result = [];
  let hideRest = false, personalNext = false;
  for (const raw of rawSegments.slice(0, MAX_SEGMENTS)) {
    const decoded = decodeSegment(raw);
    const safe = hideRest ? '[token]' : decoded === null ? '[redacted]' : cleanSegment(decoded, personalNext);
    // Leave room for a full marker, rather than publishing a truncated segment.
    if (('/' + [...result, safe].join('/')).length > MAX_PUBLIC_PATH - 12) {
      result.push('[truncated]');
      return '/' + result.join('/');
    }
    result.push(safe);
    if (decoded !== null && SENSITIVE_ROUTES.test(decoded.replace(/\.(?:php|aspx?|jsp)$/i, ''))) hideRest = true;
    personalNext = decoded !== null && PERSONAL_ROUTES.test(decoded);
  }
  if (rawSegments.length > MAX_SEGMENTS) result.push('[truncated]');
  return '/' + result.join('/');
}

// The dashboard deliberately shows the complete requested path at the
// operator's request. This is separate from sanitizePublicPath above: the
// latter remains useful for canonical classification hints, while the event
// log stores and returns the raw path here. Query strings and fragments are
// not paths and remain excluded. No segment is decoded, masked or truncated;
// the UI renders the value as a text node, never as HTML.
export function fullRequestPath(input) {
  if (typeof input !== 'string' || !input.startsWith('/')) return null;
  return input.split(/[?#]/, 1)[0] || '/';
}
