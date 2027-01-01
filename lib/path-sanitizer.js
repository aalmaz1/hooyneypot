const MAX_SEGMENTS = 12;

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

// Bounded normalization is used only for endpoint classification. It is never
// used to mask or replace the path shown to the operator.
export function normalizePathForClassification(input) {
  if (typeof input !== 'string' || !input.startsWith('/') || input.length > 8192) return null;
  const rawSegments = input.split(/[?#]/, 1)[0].split('/').filter(Boolean);
  if (rawSegments.length > MAX_SEGMENTS) return null;
  const segments = [];
  for (const raw of rawSegments) {
    const decoded = decodeSegment(raw);
    if (decoded === null || /[\\/\\\\?#\u0000-\u001f\u007f<>]/.test(decoded)) return null;
    segments.push(decoded);
  }
  return '/' + segments.join('/');
}

// Return the complete requested path. No segment is decoded, masked, replaced
// or truncated: email addresses, IDs, tokens, encoded values and literal
// bracketed text all remain exactly as requested. Query strings and fragments
// are not path segments and remain excluded.
export function fullRequestPath(input) {
  if (typeof input !== 'string' || !input.startsWith('/')) return null;
  return input.split(/[?#]/, 1)[0] || '/';
}

// Kept under the old name for classification callers. It now has the same
// full-path behavior as fullRequestPath; only invalid non-path input falls
// back to the legacy placeholder.
export function sanitizePublicPath(input) {
  return fullRequestPath(input) ?? '/[redacted]';
}
