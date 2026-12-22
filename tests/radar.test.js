import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { createClock } from '../src/time.js';
import { renderRadar } from '../src/radar.js';
import { translate } from '../src/i18n.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
function setup() {
  const { document } = parseHTML(html);
  const state = { data: null, demo: false, disconnected: false, t: text => translate(text, 'en'), locale: 'en-GB', clock: createClock({ mode: 'utc' }) };
  return { document, state, render: () => renderRadar(document, state) };
}
function sample(total = 32, latest = 1796400000) {
  return { stats: { total }, lifetimeTotal: 1284, lifetimeStartedAt: Date.parse('2026-12-05T00:00:00Z') / 1000, events: Array.from({ length: 16 }, (_, i) => ({ id: i + 1, created_at: latest - i * 60 })), updatedAt: latest };
}

test('monitor has no fabricated activity before data or when an empty response arrives', () => {
  const { document, state, render } = setup();
  render();
  assert.equal(document.querySelector('#activity-radar').dataset.state, 'waiting');
  assert.equal(document.querySelectorAll('.radar-blip').length, 0);
  assert.equal(document.querySelector('#radar-total').textContent, '—');
  assert.equal(document.querySelector('#radar-lifetime-total').textContent, '—');
  assert.equal(document.querySelector('#radar-lifetime-note').textContent, '');
  state.data = { stats: { total: 0 }, events: [], updatedAt: 1796400000 };
  render();
  assert.equal(document.querySelector('#radar-total').textContent, '0');
  assert.equal(document.querySelector('#radar-latest').textContent, '—');
  assert.equal(document.querySelectorAll('.radar-blip').length, 0);
});

test('API data updates the counter, latest timestamp and at most twelve deterministic points', () => {
  const { document, state, render } = setup();
  state.data = sample(); render();
  assert.equal(document.querySelector('#radar-total').textContent, '32');
  assert.equal(document.querySelector('#radar-lifetime-total').textContent, '1,284');
  assert.match(document.querySelector('#radar-lifetime-note').textContent, /05 Dec 2026 UTC/);
  assert.equal(document.querySelectorAll('.radar-blip').length, 12);
  const positions = [...document.querySelectorAll('.radar-blip')].map(dot => dot.getAttribute('style'));
  render();
  assert.deepEqual([...document.querySelectorAll('.radar-blip')].map(dot => dot.getAttribute('style')), positions);
  state.data = sample(48, 1796403600); render();
  assert.equal(document.querySelector('#radar-total').textContent, '48');
  assert.equal(document.querySelector('#radar-latest').textContent, new Date(1796403600 * 1000).toISOString().slice(11, 19) + ' UTC');
  assert.equal(document.querySelector('#activity-radar').dataset.state, 'ready');
});

test('offline status retains stale data, demo is explicit, and labels switch language', () => {
  const { document, state, render } = setup();
  state.data = sample(); state.disconnected = true; render();
  assert.equal(document.querySelector('#activity-radar').dataset.state, 'offline');
  assert.equal(document.querySelector('#radar-total').textContent, '32');
  assert.equal(document.querySelector('#radar-state').textContent, 'Log disconnected');
  state.demo = true; render();
  assert.equal(document.querySelector('#activity-radar').dataset.state, 'demo');
  assert.match(document.querySelector('#radar-caption').textContent, /simulated/);
  state.t = text => translate(text, 'ru'); state.locale = 'ru-RU'; render();
  assert.equal(document.querySelector('#radar-state').textContent, 'ДЕМОСОБЫТИЯ');
  assert.match(document.querySelector('#radar-caption').textContent, /вымышленные/);
  assert.match(document.querySelector('#radar-lifetime-note').textContent, /С начала истории/);
  assert.match(document.querySelector('#radar-lifetime-note').textContent, /05 дек/);
});
