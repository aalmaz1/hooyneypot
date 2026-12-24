import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { parseHTML } from 'linkedom';
import { record } from '../lib/honeypot.js';
import { onRequest, monthWindow } from '../functions/api/history.js';
import { renderHistory } from '../src/history.js';
import { translate } from '../src/i18n.js';

test('history window crosses year boundaries and validates input before querying', async () => {
  assert.deepEqual(monthWindow(new Date('2026-01-31T23:59:59Z')), { current: '2026-01', first: '2025-02' });
  for (const month of ['2026-13', "x' OR 1=1", '2020-01', '9999-01']) {
    assert.equal((await onRequest({ request: new Request('https://example.test/api/history?month=' + encodeURIComponent(month)), env: {} })).status, 400);
  }
  assert.equal((await onRequest({ request: new Request('https://example.test/api/history', { method: 'POST' }), env: {} })).status, 405);
  assert.equal((await onRequest({ request: new Request('https://example.test/api/history'), env: {} })).status, 503);
});

test('SQLite triggers count actual inserts, preserve totals after retention and record both caps', async () => {
  const schema = (await Promise.all(['0001_events.sql','0002_public_diagnostics.sql','0003_client_family.sql','0004_monthly_history.sql','0005_lifetime_total.sql','0006_sealed_path.sql'].map(name => readFile(new URL('../migrations/' + name, import.meta.url), 'utf8')))).join('\n');
  const now = Math.floor(Date.now()/1000);
  async function capture(category, timestamp = now) {
    let queries;
    await record({ prepare(sql) { return { bind(...args) { return { sql, args }; } }; }, async batch(items) { queries = items; } }, { category, target: '/.env', country: 'XX', method: 'GET' }, timestamp);
    return queries;
  }
  const known = await capture('secrets'), unknown = await capture('unknown');
  const future = new Date(); future.setUTCFullYear(future.getUTCFullYear()+2);
  const cleanup = await capture('secrets', Math.floor(future.getTime()/1000));
  const result = spawnSync('python3', ['-c', `
import json,sqlite3,sys
x=json.load(sys.stdin); c=sqlite3.connect(':memory:'); c.executescript(x['schema'])
def run(items):
 with c:
  for q in items: c.execute(q['sql'],q['args'])
for _ in range(252): run(x['unknown'])
assert c.execute('SELECT count(*) FROM events').fetchone()[0]==250
assert c.execute('SELECT unknown_limited FROM daily_history').fetchone()[0]==1
for _ in range(4752): run(x['known'])
assert c.execute('SELECT count(*) FROM events').fetchone()[0]==5000
assert c.execute('SELECT SUM(count) FROM daily_categories').fetchone()[0]==5000
assert c.execute('SELECT global_limited FROM daily_history').fetchone()[0]==1
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==5000
c.execute('DELETE FROM events'); c.commit()
assert c.execute('SELECT SUM(count) FROM daily_categories').fetchone()[0]==5000
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==5000
run(x['cleanup'])
assert c.execute('SELECT SUM(count) FROM daily_categories').fetchone()[0]==1
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==5001
assert c.execute('SELECT count(*) FROM daily_history').fetchone()[0]==1
`], { input: JSON.stringify({ schema, known, unknown, cleanup }), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('month rendering distinguishes gaps, future and partial days; leap-year days and RU labels', () => {
  const { document } = parseHTML('<div id="history-total"></div><div id="history-status"></div><div id="history-start"></div><div id="history-bars"></div><div id="history-categories"></div>');
  const data = { month: '2024-02', startedAt: Date.parse('2024-02-03T12:00Z')/1000, updatedAt: Date.parse('2024-02-05T12:00Z')/1000, days: [{ day: '2024-02-03', unknown_limited: 1 }], counts: [{ day: '2024-02-03', category: 'unknown', count: 250 }] };
  renderHistory(document, data, x=>x, 'en-GB');
  assert.equal(document.querySelectorAll('.history-day').length, 29);
  assert.equal(document.querySelector('#history-total').textContent, '250');
  const bars = [...document.querySelectorAll('.history-day')];
  assert.match(bars[0].title, /Before history/);
  assert.match(bars[2].title, /limit reached.*Partial day/);
  assert.match(bars[3].title, /coverage unknown/);
  assert.match(bars[5].title, /Future day/);
  renderHistory(document, data, x=>translate(x,'ru'), 'ru-RU');
  assert.match(document.querySelector('#history-status').textContent, /Неполный месяц/);
});

test('history API returns only aggregate data and fails explicitly on storage errors', async () => {
  const db = { prepare(sql) { assert.doesNotMatch(sql, /masked_ip|source_id|path_hint|client/); return { bind() { return {}; } }; }, async batch() { return [{ results: [{ started_at: 123 }] }, { results: [] }, { results: [] }]; } };
  const response = await onRequest({ request: new Request('https://example.test/api/history'), env: { DB: db } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal((await response.json()).startedAt, 123);
  db.batch = async () => { throw new Error('offline'); };
  assert.equal((await onRequest({ request: new Request('https://example.test/api/history'), env: { DB: db } })).status, 503);
});

test('bundled history controls load real data independently of demo and translate dynamic output', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const month = new Date().toISOString().slice(0,7);
  const now = Math.floor(Date.now()/1000);
  const history = { month, startedAt: now, updatedAt: now, days: [], counts: [{ day: month+'-01', category: 'secrets', count: 7 }] };
  const requests = [];
  let fail = false;
  new Function('document','NodeFilter','localStorage','fetch','setInterval',bundle)(document, { SHOW_TEXT: 4 }, { getItem() { return null; }, setItem() {} }, async url => {
    requests.push(url);
    if (url.startsWith('/api/history')) return fail ? new Response('', { status:503 }) : Response.json(history);
    return Response.json({ events: [], stats: {}, hours: [], targets: [], updatedAt: now });
  }, () => 0);
  const click = selector => document.querySelector(selector).dispatchEvent(new window.Event('click'));
  await new Promise(r=>setTimeout(r,0));
  click('#demo'); click('#history-load');
  await new Promise(r=>setTimeout(r,0));
  assert.equal(document.querySelector('#history-total').textContent,'7');
  assert.ok(requests.some(x=>x==='/api/history?month='+month));
  click('[data-language="ru"]');
  assert.match(document.querySelector('#history-status').textContent,/Неполный месяц/);
  fail = true; click('#history-load');
  await new Promise(r=>setTimeout(r,0));
  assert.equal(document.querySelector('#history-total').textContent,'—');
  assert.match(document.querySelector('#history-status').textContent,/недоступна/);
  assert.equal(document.querySelector('#history-bars').children.length,0);
});

test('history migration does not backfill existing events and failed transactions leave no aggregates', async () => {
  const base = (await Promise.all(['0001_events.sql','0002_public_diagnostics.sql','0003_client_family.sql'].map(name => readFile(new URL('../migrations/' + name, import.meta.url),'utf8')))).join('\n');
  const migration = await readFile(new URL('../migrations/0004_monthly_history.sql', import.meta.url),'utf8');
  const result = spawnSync('python3', ['-c', `
import json,sqlite3,sys
x=json.load(sys.stdin); c=sqlite3.connect(':memory:'); c.executescript(x['base'])
sql="INSERT INTO events(created_at,category,target,method,country) VALUES (1796400000,'secrets','/.env','GET','XX')"
c.execute(sql);c.commit();c.executescript(x['migration'])
assert c.execute('SELECT COUNT(*) FROM daily_categories').fetchone()[0]==0
try:
 with c:
  c.execute(sql)
  c.execute('INSERT INTO nonexistent_table VALUES (1)')
except sqlite3.OperationalError: pass
assert c.execute('SELECT COUNT(*) FROM daily_categories').fetchone()[0]==0
assert c.execute('SELECT COUNT(*) FROM daily_history').fetchone()[0]==0
assert c.execute('SELECT COUNT(*) FROM events').fetchone()[0]==1
`], { input: JSON.stringify({base,migration}), encoding:'utf8' });
  assert.equal(result.status,0,result.stderr);
});

test('lifetime counter seeds from available history and survives detailed-event deletion', async () => {
  const base = (await Promise.all(['0001_events.sql','0002_public_diagnostics.sql','0003_client_family.sql'].map(name => readFile(new URL('../migrations/' + name, import.meta.url),'utf8')))).join('\n');
  const history = await readFile(new URL('../migrations/0004_monthly_history.sql', import.meta.url),'utf8');
  const lifetime = await readFile(new URL('../migrations/0005_lifetime_total.sql', import.meta.url),'utf8');
  const result = spawnSync('python3', ['-c', `
import json,sqlite3,sys
x=json.load(sys.stdin); c=sqlite3.connect(':memory:'); c.executescript(x['base'])
def insert(ts):
 c.execute("INSERT INTO events(created_at,category,target,method,country) VALUES (?,'unknown','/[unclassified]','GET','XX')",(ts,)); c.commit()
insert(1796400000) # pre-history event: not part of the documented history window
c.executescript(x['history'])
assert c.execute('SELECT COUNT(*) FROM daily_categories').fetchone()[0]==0
insert(1796400060); insert(1796400120)
assert c.execute('SELECT SUM(count) FROM daily_categories').fetchone()[0]==2
started=c.execute('SELECT started_at FROM history_meta WHERE id=1').fetchone()[0]
c.executescript(x['lifetime'])
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==2
insert(1796400180)
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==3
assert c.execute('SELECT started_at FROM history_meta WHERE id=1').fetchone()[0]==started
c.execute('DELETE FROM events'); c.commit()
assert c.execute('SELECT total FROM lifetime_total WHERE id=1').fetchone()[0]==3
`], { input: JSON.stringify({base,history,lifetime}), encoding:'utf8' });
  assert.equal(result.status,0,result.stderr);
});
