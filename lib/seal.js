// Operator-only recovery for paths that could not be published safely.
// The sealed copy is AES-GCM ciphertext. It is never returned by a public
// endpoint, it is readable only with an operator-held key, and it is deleted
// together with the event by the normal seven-day retention. When the key is
// not configured nothing is sealed at all.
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

// Both a key and a secret are required: a key without an operator secret would
// only add recoverable storage without adding a way to use it safely.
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

// Constant-time-ish comparison so a wrong secret leaks no early-exit timing.
export function matchesSecret(value, expected) {
  if (typeof value !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = encoder.encode(value);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}
