// Parse addresses locally; never perform reverse DNS or send visitor data elsewhere.
export function parseAddress(value) {
  if (typeof value !== 'string' || value.length > 45) return null;
  const ipv4 = value.split('.');
  if (ipv4.length === 4 && ipv4.every(x => /^(0|[1-9][0-9]{0,2})$/.test(x) && Number(x) <= 255)) {
    return { normalized: ipv4.join('.'), masked: ipv4.slice(0, 3).join('.') + '.xxx' };
  }
  let address = value.toLowerCase();
  if (address.includes('.')) {
    const split = address.lastIndexOf(':');
    const tail = address.slice(split + 1).split('.');
    if (tail.length !== 4 || !tail.every(x => /^(0|[1-9][0-9]{0,2})$/.test(x) && Number(x) <= 255)) return null;
    address = address.slice(0, split + 1) + ((Number(tail[0]) << 8) | Number(tail[1])).toString(16) + ':' + ((Number(tail[2]) << 8) | Number(tail[3])).toString(16);
  }
  if (!/^[0-9a-f:]+$/.test(address) || !address.includes(':')) return null;
  const parts = address.split('::');
  if (parts.length > 2) return null;
  const left = parts[0] ? parts[0].split(':') : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  if (![...left, ...right].every(x => /^[0-9a-f]{1,4}$/.test(x))) return null;
  if (parts.length === 1 ? left.length !== 8 : left.length + right.length >= 8) return null;
  const groups = [...left, ...Array(parts.length === 2 ? 8 - left.length - right.length : 0).fill('0'), ...right].map(x => parseInt(x, 16));
  // IPv4-mapped IPv6 must not expose all IPv4 bits via the prefix.
  if (groups.slice(0, 5).every(x => x === 0) && groups[5] === 65535) {
    return parseAddress([groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join('.'));
  }
  return { normalized: groups.map(x => x.toString(16).padStart(4, '0')).join(':'), masked: groups.slice(0, 3).map(x => x.toString(16)).join(':') + ':… (/48)' };
}
// Output is drawn exclusively from this vocabulary. No original segment is echoed.
const PATH_FAMILIES = ['vendor/phpunit', 'phpunit', 'wp-content', 'wp-includes', 'cgi-bin', '.aws', '.ssh', '.well-known', 'autodiscover', 'owa', 'ecp', 'boaform', 'solr', 'jenkins', 'actuator', 'vendor', 'uploads'];
export function pathHint(path) {
  const p = path.toLowerCase();
  const family = PATH_FAMILIES.find(prefix => p === '/' + prefix || p.startsWith('/' + prefix + '/'));
  return family ? '/' + family + '/…' : '/[redacted]';
}
export async function publicSource(request, secret, now = Math.floor(Date.now() / 1000)) {
  // Local/non-Cloudflare requests must not impersonate sources with a supplied header.
  const address = request.cf ? parseAddress(request.headers.get('CF-Connecting-IP')) : null;
  if (!address) return { masked_ip: null, source_id: null };
  let source_id = null;
  if (typeof secret === 'string' && secret.length >= 32) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const day = new Date(now * 1000).toISOString().slice(0, 10);
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(day + '|' + address.normalized));
    source_id = 'source-' + [...new Uint8Array(signature)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  }
  return { masked_ip: address.masked, source_id };
}
