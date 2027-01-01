import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { createClock, timeMode } from '../src/time.js';
const timestamp = Date.parse('2026-01-01T18:04:05Z') / 1000;

test('local formatting uses the browser zone, including dates crossing midnight', () => {
  const local = createClock({ localZone: 'Asia/Seoul', locale: 'en-GB' });
  assert.equal(local.zone, 'Asia/Seoul');
  assert.equal(local.time(timestamp), '03:04:05');
  assert.match(local.full(timestamp), /02 Jan 2026/);
  assert.match(local.full(timestamp), /GMT\+09:00/);
  assert.equal(local.labeled(timestamp), '03:04:05 Asia/Seoul');
  assert.equal(createClock({ mode: 'utc', localZone: 'Asia/Seoul' }).time(timestamp), '18:04:05');
  assert.equal(createClock({ mode: 'utc' }).zone, 'UTC');
});

test('calendar date follows the selected display zone and locale', () => {
  const local = createClock({ localZone: 'Asia/Seoul', locale: 'en-GB' });
  assert.equal(local.time(timestamp), '03:04:05');
  assert.equal(local.day(timestamp), '02 Jan 2026');
  const utc = createClock({ mode: 'utc', locale: 'en-GB' });
  assert.equal(utc.time(timestamp), '18:04:05');
  assert.equal(utc.day(timestamp), '01 Jan 2026');
  const russian = createClock({ localZone: 'Asia/Seoul', locale: 'ru-RU' });
  assert.match(russian.day(timestamp), /02/);
  assert.match(russian.day(timestamp), /2026/);
});

test('DST repeated hours have full-date tooltips with different UTC offsets', () => {
  const local = createClock({ localZone: 'America/New_York' });
  const first = Date.parse('2026-11-01T05:30:00Z') / 1000;
  const second = Date.parse('2026-11-01T06:30:00Z') / 1000;
  assert.equal(local.time(first), '01:30:00');
  assert.equal(local.time(second), '01:30:00');
  assert.match(local.full(first), /GMT-04:00/);
  assert.match(local.full(second), /GMT-05:00/);
});

test('invalid preferences default to local; invalid zones safely fall back to UTC', () => {
  assert.equal(timeMode(null), 'local');
  assert.equal(timeMode('anything'), 'local');
  assert.equal(timeMode('utc'), 'utc');
  assert.equal(createClock({ localZone: 'Invalid/Zone' }).zone, 'UTC');
});

test('display mode persists across reloads, updates radar/tooltips, and preserves demo and filters', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const saved = new Map();
  let requests = 0;
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const data = { events: [{ id: 1, created_at: timestamp, category: 'secrets', event_type: 'env', target: '/.env', country: 'XX', method: 'GET' }], stats: { total: 1 }, hours: [{ hour: Math.floor(timestamp / 3600) * 3600, count: 1 }], targets: [], updatedAt: timestamp };
  async function load() {
    const { document, window } = parseHTML(html);
    new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, storage, async () => { requests++; return Response.json(data); }, () => 0);
    await new Promise(resolve => setTimeout(resolve, 0));
    return { document, click: selector => document.querySelector(selector).dispatchEvent(new window.Event('click')) };
  }
  const first = await load();
  assert.equal(first.document.querySelector('[data-time-mode="local"]').getAttribute('aria-pressed'), 'true');
  first.click('[data-time-mode="utc"]');
  assert.equal(saved.get('hooyneypot-time-mode'), 'utc');
  assert.equal(first.document.querySelector('#event-time-heading').textContent, 'TIME · UTC');
  assert.equal(first.document.querySelector('#events td > span').textContent, '18:04:05');
  assert.equal(first.document.querySelector('#events td .event-date').textContent, '01 Jan 2026');
  assert.equal(first.document.querySelector('#radar-latest').textContent, '18:04:05 UTC');
  assert.match(first.document.querySelector('#events td').title, /2026/);
  assert.equal(first.document.querySelectorAll('#events tr:first-child td').length, 7, 'date is a second line, not a new column');
  assert.match(first.document.querySelector('.bar').title, /UTC/);
  assert.equal(requests, 1, 'format switches must not fetch again');
  // Check the fixed event timestamp before demo mode replaces it with events
  // generated at the current time. Demo dates must not be tied to 2026.
  first.click('[data-language="ru"]');
  assert.match(first.document.querySelector('#event-time-heading').textContent, /ВРЕМЯ/);
  assert.match(first.document.querySelector('#events td .event-date').textContent, /2026/);
  first.click('#demo'); first.click('[data-filter="secrets"]'); first.click('[data-time-mode="local"]');
  assert.equal(first.document.querySelector('#activity-radar').dataset.state, 'demo');
  assert.equal(first.document.querySelector('[data-filter="secrets"]').classList.contains('selected'), true);
  first.click('[data-time-mode="utc"]');
  const second = await load();
  assert.equal(second.document.querySelector('[data-time-mode="utc"]').getAttribute('aria-pressed'), 'true');
  assert.equal(second.document.querySelector('#events td > span').textContent, '18:04:05');
  // Language was saved as RU before reload, so the date follows ru-RU formatting.
  assert.match(second.document.querySelector('#events td .event-date').textContent, /01.*2026/);
  assert.match(second.document.querySelector('#events td .event-date').textContent, /янв/);
});
