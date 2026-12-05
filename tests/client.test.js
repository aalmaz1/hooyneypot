import test from 'node:test';
import assert from 'node:assert/strict';
import { clientFamily } from '../lib/client.js';
import { onRequest } from '../functions/_middleware.js';

test('client families are normalized with browser precedence and no raw text', () => {
  for (const [ua, expected] of [
    ['curl/8.1 secret', 'curl'], ['Wget/1.0', 'Wget'], ['python-requests/2.32', 'python-requests'],
    ['python-httpx/0.28', 'HTTPX'], ['Go-http-client/1.1', 'Go HTTP client'], ['axios/1.0', 'Axios'],
    ['Mozilla/5.0 Chrome/130 Safari/537 Edg/130', 'Edge'],
    ['Mozilla Chrome/130 Safari/537 OPR/100', 'Opera'],
    ['Mozilla Chrome/130 SamsungBrowser/20', 'Samsung Internet'],
    ['Mozilla FxiOS/120', 'Firefox'], ['Mozilla CriOS/120 Safari/600', 'Chrome'],
    ['Mozilla Version/17.0 Mobile/abc Safari/605', 'Safari'],
    ['Googlebot/2.1', 'Googlebot'], ['bingbot/2.0', 'Bingbot'],
    ['<script>private@example.com</script>', 'Other'], [null, null], ['', null], ['   ', null]
  ]) assert.equal(clientFamily(ua), expected, String(ua));
  assert.equal(clientFamily('x'.repeat(2048) + 'curl/1'), 'Other');
});

test('middleware persists only the normalized client family', async () => {
  const statements = [];
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(items) { statements.push(...items); } };
  await onRequest({ request: new Request('https://example.test/.env', { headers: { 'User-Agent': 'curl/8.99 UNIQUE_PRIVATE_HEADER' } }), env: { DB: db } });
  const insert = statements.find(x => x.sql.startsWith('INSERT INTO events'));
  assert.ok(insert.sql.includes('client'));
  assert.equal(insert.args[8], 'curl');
  assert.ok(!JSON.stringify(statements).includes('UNIQUE_PRIVATE_HEADER'));
});

test('browser table renders client families, legacy fallback, EN/RU and empty colspan', async () => {
  const { readFile } = await import('node:fs/promises');
  const { parseHTML } = await import('linkedom');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const events = ['curl', null, 'Other'].map((client, i) => ({ id: i, client, category: 'secrets', country: 'XX', target: '/.env', method: 'GET', created_at: 1796400000 }));
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem() { return null; }, setItem() {} }, async () => Response.json({ events, stats: {}, hours: [], targets: [], updatedAt: 1796400000 }), () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual([...document.querySelectorAll('.event-client')].map(x => x.textContent), ['curl', 'No data', 'Other client']);
  assert.equal(document.querySelectorAll('#events tr:first-child td').length, 7);
  const click = selector => document.querySelector(selector).dispatchEvent(new window.Event('click'));
  click('[data-language="ru"]');
  assert.deepEqual([...document.querySelectorAll('.event-client')].map(x => x.textContent), ['curl', 'Нет данных', 'Другой клиент']);
  assert.equal(document.querySelector('thead th:last-child').textContent, 'КЛИЕНТ');
  click('[data-filter="cms"]');
  assert.equal(document.querySelector('#events td').colSpan, 7);
});
