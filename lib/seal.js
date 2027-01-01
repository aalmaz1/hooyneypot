// Legacy AES-GCM helpers for rows written before full paths became public.
// New middleware does not create sealed copies. The public APIs use openSealed
// with REVEAL_KEY to recover those old rows, but never return the ciphertext.
// The sealing and secret-comparison helpers below remain only for compatibility
// with old callers/fixtures; the reveal flow does not use REVEAL_SECRET.
const KEY_BYTES = 32;
const MAX_SEALED_INPUT = 2048;
const encoder = new TextEncoder();

function toBase64(bytes) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
function fromBase64(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const text = atob(value);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes;
  } catch { return null; }
}
function decodeKey(value) {
  const bytes = fromBase64(typeof value === 'string' ? value.trim() : '');
  return bytes && bytes.length === KEY_BYTES ? bytes : null;
}
async function importKey(value, usages) {
  const raw = decodeKey(value);
  if (!raw) return null;
  try { return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, usages); }
  catch { return null; }
}

// Legacy configuration check for the old sealing API. It is not used by the
// public reveal flow, which needs only REVEAL_KEY to read an old sealed row.
export function revealConfigured(env) {
  return Boolean(decodeKey(env?.REVEAL_KEY) && typeof env?.REVEAL_SECRET === 'string' && env.REVEAL_SECRET.length >= 16);
}

export async function sealPath(path, env) {
  if (!revealConfigured(env) || typeof path !== 'string' || !path.startsWith('/')) return null;
  const key = await importKey(env.REVEAL_KEY, ['encrypt']);
  if (!key) return null;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(path.slice(0, MAX_SEALED_INPUT))));
    const combined = new Uint8Array(iv.length + cipher.length);
    combined.set(iv);
    combined.set(cipher, iv.length);
    return toBase64(combined);
  } catch { return null; }
}

export async function openSealed(sealed, env) {
  const combined = fromBase64(sealed);
  if (!combined || combined.length <= 12) return null;
  const key = await importKey(env?.REVEAL_KEY, ['decrypt']);
  if (!key) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: combined.slice(0, 12) }, key, combined.slice(12));
    return new TextDecoder().decode(plain);
  } catch { return null; }
}

// Unused legacy helper retained for old callers; no request path checks it.
export function matchesSecret(value, expected) {
  if (typeof value !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = encoder.encode(value);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}
