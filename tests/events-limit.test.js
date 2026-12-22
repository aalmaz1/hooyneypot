import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { DAILY_LIMIT, UNKNOWN_LIMIT } from '../lib/honeypot.js';
import { onRequest } from '../functions/api/events.js';

const today = new Date().toISOString().slice(0, 10);
function emptyResults(budgetRows = []) {
  return [
    { results: [] }, { results: [{ total: 0, countries: 0, secrets: 0 }] },
    { results: [] }, { results: [] }, { results: budgetRows }, { results: [{ count: 0 }] },
    { results: [{ total: 1234, started_at: 1796428800 }] }
  ];
}
function fakeDb(budgetRows) {
  return {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch() { return emptyResults(budgetRows); }
  };
}

for (const [name, rows, globalLimited, unknownLimited] of [
  ['no budget reached', [], false, false],
  ['only the unknown-event budget reached', [{ day: today + ':unknown', count: UNKNOWN_LIMIT + 1 }], false, true],
  ['only the global budget reached', [{ day: today, count: DAILY_LIMIT + 1 }], true, false],
  ['both budgets reached', [{ day: today, count: DAILY_LIMIT + 1 }, { day: today + ':unknown', count: UNKNOWN_LIMIT + 1 }], true, true]
]) {
  test(`events API reports ${name} independently`, async () => {
    const response = await onRequest({ request: new Request('https://example.test/api/events'), env: { DB: fakeDb(rows) } });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.limited, globalLimited);
    assert.equal(data.unknownLimited, unknownLimited);
    assert.equal(data.lifetimeTotal, 1234);
    assert.equal(data.lifetimeStartedAt, 1796428800);
  });
}

test('events API fails closed instead of fabricating a lifetime zero before migration', async () => {
  const db = { prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch() { return emptyResults().slice(0, 6); } };
  const response = await onRequest({ request: new Request('https://example.test/api/events'), env: { DB: db } });
  assert.equal(response.status, 503);
});

test('dashboard shows the unknown-only limit notice in English and Russian', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const data = { events: [], stats: { total: 0, countries: 0, secrets: 0 }, hours: [], targets: [], limited: false, unknownLimited: true, updatedAt: 1796400000 };
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(
    document, { SHOW_TEXT: 4 }, { getItem() { return null; }, setItem() {} },
    async () => Response.json(data), () => 0
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  const notice = document.querySelector('#notice');
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /Unclassified-event recording limit reached/);
  document.querySelector('[data-language="ru"]').dispatchEvent(new window.Event('click'));
  assert.match(notice.textContent, /Достигнут лимит записи неизвестных событий/);
});
