import { renderHistory, createElement } from './history.js';
import { createClock, timeMode } from './time.js';
import { renderRadar } from './radar.js';
import { CATEGORY_LABELS, EVENT_LABELS, describeStoredEvent } from '../lib/classification.js';
import { translate, localeFor, supportedLanguage } from './i18n.js';
const $ = (id) => document.getElementById(id);
let language = 'en';
try { language = supportedLanguage(localStorage.getItem('hooyneypot-language')); } catch { /* Storage may be disabled. */ }
const t = text => translate(text, language);
const locale = () => localeFor(language);
let selectedTimeMode = 'local';
try { selectedTimeMode = timeMode(localStorage.getItem('hooyneypot-time-mode')); } catch { /* In-memory preference still works. */ }
const clock = () => createClock({ mode: selectedTimeMode, locale: locale() });
function updateTimeControls() {
  const zone = clock().zone;
  $('event-time-heading').textContent = t('TIME') + ' · ' + zone;
  $('time-zone-label').textContent = zone;
  document.querySelectorAll('[data-time-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.timeMode === selectedTimeMode)));
}

let regions = new Intl.DisplayNames([language], { type: 'region' });
let disconnected = false;
let demo = false, filter = 'all', data = null, loading = false;
const element = (tag, text, cls) => createElement(document, tag, text, cls);
function demoData() {
  const now = Math.floor(Date.now() / 1000);
  const paths = [['secrets', '/.env'], ['cms', '/wp-login.php'], ['login', '/admin'], ['files', '/backup.zip'], ['secrets', '/.git/config']];
  const events = Array.from({ length: 32 }, (_, i) => describeStoredEvent({ id: i, created_at: now - i * 137, category: paths[i % 5][0], target: paths[i % 5][1], method: i % 4 ? 'GET' : 'POST', country: ['DE', 'US', 'NL', 'FR', 'SG'][i % 5], client: ['curl', 'Chrome', 'python-requests', 'Firefox', null][i % 5], masked_ip: '192.0.2.xxx', source_id: 'demo-source-' + (i % 5), path_hint: paths[i % 5][1] }));
  return { events, stats: { total: 1248, countries: 23, secrets: 386 }, hours: Array.from({ length: 24 }, (_, i) => ({ hour: Math.floor(now / 3600) * 3600 - (23 - i) * 3600, count: [14, 26, 18, 35, 25, 49, 32, 15, 48, 36, 73, 50, 34, 62, 46, 95, 42, 65, 84, 57, 38, 62, 99, 142][i] })), targets: paths.map((p, i) => ({ target: p[1], count: [386, 301, 246, 193, 122][i] })), limited: false, updatedAt: now };
}
function updateRadar() { renderRadar(document, { data, demo, disconnected, t, locale: locale(), clock: clock() }); }
// Masking is intentional, but it can be too strict. Five clicks on a masked path
// offer an operator check against the encrypted copy; the secret is never stored
// in the browser and is verified on the server.
const REVEAL_CLICKS = 5;
const REVEAL_WINDOW = 4000;
function revealTarget(cell, event) {
  const label = element('span', cell.textContent, 'redacted-label');
  const form = element('form', '', 'reveal-form');
  const input = element('input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', t('Operator secret'));
  input.placeholder = t('Operator secret');
  const submit = element('button', t('Show'));
  submit.type = 'submit';
  const cancel = element('button', t('Cancel'));
  cancel.type = 'button';
  const status = element('small', '', 'reveal-status');
  status.setAttribute('role', 'status');
  form.append(input, submit, cancel, status);
  const close = () => { input.value = ''; status.textContent = ''; cell.replaceChildren(label); };
  cancel.addEventListener('click', close);
  form.addEventListener('submit', async submitted => {
    submitted.preventDefault();
    if (!input.value) { status.textContent = t('Operator secret is required.'); return; }
    submit.disabled = true;
    status.textContent = t('Checking…');
    try {
      const response = await fetch('/api/reveal', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: event.id, secret: input.value }) });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && typeof payload.path === 'string' && payload.path.startsWith('/')) {
        cell.replaceChildren(element('code', payload.path, 'revealed-path'));
        cell.title = t('Revealed from the encrypted operator copy.');
        return;
      }
      status.textContent = response.status === 403 ? t('Wrong secret.') : t('Path could not be revealed.');
      submit.disabled = false;
    } catch {
      status.textContent = t('Path could not be revealed.');
      submit.disabled = false;
    }
  });
  cell.replaceChildren(label, form);
  input.focus();
}
function attachReveal(cell, event) {
  cell.classList.add('path-reveal');
  cell.tabIndex = 0;
  let clicks = 0;
  let timer = null;
  const register = () => {
    clicks += 1;
    clearTimeout(timer);
    if (clicks >= REVEAL_CLICKS) { clicks = 0; revealTarget(cell, event); return; }
    timer = setTimeout(() => { clicks = 0; }, REVEAL_WINDOW);
  };
  cell.addEventListener('click', ev => { if (!ev.target.closest('.reveal-form')) register(); });
  cell.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); register(); } });
}

function render() {
  updateTimeControls();
  updateRadar();
  if (!data) return;
  const displayClock = clock();
  for (const key of ['total', 'countries', 'secrets']) $(key).textContent = Number(data.stats[key] || 0).toLocaleString(locale());
  $('chart-total').textContent = Number(data.stats.total || 0).toLocaleString(locale());
  const hour = Math.floor(data.updatedAt / 3600) * 3600;
  const values = Array.from({ length: 24 }, (_, i) => data.hours.find(x => x.hour === hour - (23 - i) * 3600)?.count || 0);
  const max = Math.max(...values, 1);
  $('bars').replaceChildren(...values.map((v, i) => { const bar = element('div', '', 'bar'); bar.style.height = `${Math.max(2, v / max * 100)}%`; bar.title = `${displayClock.full(hour - (23 - i) * 3600)}: ${v}`; return bar; }));
  $('targets').replaceChildren(...data.targets.map(t => { const row = element('div', '', 'target-row'); row.append(element('code', t.target), element('span', Number(t.count).toLocaleString(locale()))); const line = element('i', ''); line.style.width = `${t.count / Math.max(1, ...data.targets.map(x => x.count)) * 100}%`; row.append(line); return row; }));
  if (!data.targets.length) $('targets').append(element('p', t('No available paths in the past 24 hours.'), 'muted'));
  $('targets-note').textContent = t('Recorded paths · past 24 hours · processed where needed.');
  if (data.unavailablePathCount) $('targets-note').textContent += ' ' + Number(data.unavailablePathCount).toLocaleString(locale()) + ' ' + t('requests have no available path; included in totals, not ranked.');
  const events = data.events.filter(e => filter === 'all' || e.category === filter);
  $('event-count').textContent = events.length;
  $('events').replaceChildren(...events.map(e => {
    const row = document.createElement('tr');
    const time = element('td', '');
    time.title = displayClock.full(e.created_at);
    time.append(element('span', displayClock.time(e.created_at)), element('small', displayClock.day(e.created_at), 'event-date'));
    let country = t('Unknown'); try { if (e.country !== 'XX') country = regions.of(e.country); } catch { /* Unknown code */ }
    const label = element('td', ''); label.title = t('Endpoint pattern match, not a confirmed attack.'); label.append(element('span', t(EVENT_LABELS[e.event_type] || CATEGORY_LABELS[e.category] || 'Request'), `tag ${e.category}`));
    if (e.category === 'unknown' && e.event_type && e.event_type !== 'unknown') label.append(element('small', t('Identified from saved pattern'), 'event-basis'));
    const source = element('td', '', 'event-source');
    source.append(element('span', e.masked_ip || t('Not available'), 'source-address'), element('small', e.source_id || t('No source alias'), 'source-alias'));
    const savedPath = e.path_hint || e.target;
    const missingPath = savedPath === '/[unclassified]';
    const redactedPath = savedPath.includes('[redacted]');
    const target = element('td', missingPath ? t('Path not recorded') : redactedPath ? t('Path redacted') : savedPath);
    target.title = missingPath ? t('The requested path was not stored for this event and cannot be recovered.') : redactedPath ? t('Masked before storage. Click five times to check the encrypted operator copy.') : e.category === 'unknown' ? t('Processed path or legacy pattern; original unknown path is not stored.') : e.target;
    if (redactedPath) attachReveal(target, e);
    const client = element('td', e.client === 'Other' ? t('Other client') : (e.client || t('No data')), 'event-client');
    client.title = t('Reported User-Agent family; can be spoofed. Not proof of a bot or person.');
    row.append(time, source, element('td', country), label, target, element('td', e.method), client); return row;
  }));
  if (!events.length) { const row = document.createElement('tr'); const cell = element('td', filter === 'all' ? t('No events yet. Waiting for the first requests to decoys.') : t('No events in this category yet.'), 'empty'); cell.colSpan = 7; row.append(cell); $('events').append(row); }
  $('status').textContent = demo ? t('Demo · simulated events') : t('Monitoring active');
  $('updated').textContent = t('Updated') + ' ' + displayClock.labeled(data.updatedAt);
  const globalLimited = Boolean(data.limited);
  const unknownLimited = Boolean(data.unknownLimited);
  $('notice').hidden = !demo && !globalLimited && !unknownLimited;
  $('notice').textContent = demo
    ? t('DEMO: All figures and events are simulated. They are not saved to the log.')
    : globalLimited && unknownLimited
      ? t('Daily global and unclassified-event recording limits reached. The event log is incomplete.')
      : globalLimited
        ? t('Daily recording limit reached. The log is incomplete; new events are temporarily not being saved.')
        : t('Unclassified-event recording limit reached. Further unclassified events may not be recorded until the next UTC day; other categories may still be recorded.');
  if (disconnected && !demo) showError();
}
async function refresh() {
  if (loading) return;
  if (demo) { data = demoData(); render(); return; }
  loading = true; $('refresh').disabled = true;
  try {
    const response = await fetch('/api/events', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    disconnected = false;
    if (!demo) { data = result; render(); }
  } catch {
    disconnected = true;
    if (!demo) showError();
  } finally { loading = false; $('refresh').disabled = false; }
}
$('demo').addEventListener('click', () => { demo = !demo; $('demo').textContent = demo ? '↩ ' + t('Real events') : '◈ ' + t('Demo mode'); if (demo) { data = demoData(); render(); } else { data = { events: [], stats: {}, hours: [], targets: [], updatedAt: Math.floor(Date.now()/1000) }; render(); refresh(); } });
$('refresh').addEventListener('click', refresh);
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.filter; document.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('selected', b === button)); render(); }));

function showError() {
  updateRadar();
  $('status').textContent = t('Event log disconnected');
  $('notice').hidden = false;
  $('notice').textContent = t('Unable to load events. Check the D1 binding or try again later. You can explore the interface in demo mode.');
}
let historyData = null, historyFailed = false, historyLoading = false;
const historyNow = new Date();
$('history-month').value = historyNow.toISOString().slice(0, 7);
$('history-month').max = $('history-month').value;
$('history-month').min = new Date(Date.UTC(historyNow.getUTCFullYear(), historyNow.getUTCMonth() - 11, 1)).toISOString().slice(0, 7);
$('history-load').addEventListener('click', async () => {
  if (historyLoading) return;
  historyLoading = true; historyFailed = false; $('history-load').disabled = true; $('history-month').disabled = true;
  $('history-status').textContent = t('Loading history…');
  try {
    const response = await fetch('/api/history?month=' + encodeURIComponent($('history-month').value), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('unavailable');
    historyData = await response.json();
    renderHistory(document, historyData, t, locale());
  } catch {
    historyData = null; historyFailed = true;
    $('history-total').textContent = '—'; $('history-bars').replaceChildren(); $('history-categories').replaceChildren(); $('history-start').textContent = '';
    $('history-status').textContent = t('History unavailable. Try again.');
  } finally { historyLoading = false; $('history-load').disabled = false; $('history-month').disabled = false; }
});
$('history-month').addEventListener('change', () => {
  historyData = null; historyFailed = false;
  $('history-total').textContent = '—'; $('history-bars').replaceChildren(); $('history-categories').replaceChildren(); $('history-start').textContent = '';
  $('history-status').textContent = t('Choose a month and load history.');
});
// Capture only the original static DOM, never event data or user-controlled content.
const staticText = [];
const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  if (!['SCRIPT', 'STYLE'].includes(node.parentElement?.tagName) && node.textContent.trim()) {
    staticText.push([node, node.textContent]);
  }
}
const staticAttributes = [...document.querySelectorAll('[aria-label], meta[name="description"]')].flatMap(el =>
  ['aria-label', 'content'].filter(attr => el.hasAttribute(attr)).map(attr => [el, attr, el.getAttribute(attr)])
);
function translateStatic(text) {
  const trimmed = text.trim();
  const match = trimmed.match(/^([◈↻●↩] ?)?(.*?)( ↗)?$/u);
  return text.replace(trimmed, (match[1] || '') + t(match[2]) + (match[3] || ''));
}
function applyLanguage() {
  document.documentElement.lang = language;
  regions = new Intl.DisplayNames([language], { type: 'region' });
  for (const [node, original] of staticText) node.textContent = translateStatic(original);
  for (const [el, attr, original] of staticAttributes) el.setAttribute(attr, t(original));
  document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === language)));
  render();
  if (historyData) renderHistory(document, historyData, t, locale());
  else $('history-status').textContent = t(historyLoading ? 'Loading history…' : historyFailed ? 'History unavailable. Try again.' : 'Choose a month and load history.');
  $('demo').textContent = demo ? '↩ ' + t('Real events') : '◈ ' + t('Demo mode');
  if (disconnected && !demo) showError();
}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
  language = supportedLanguage(button.dataset.language);
  try { localStorage.setItem('hooyneypot-language', language); } catch { /* Non-persistent switch still works. */ }
  applyLanguage();
}));
document.querySelectorAll('[data-time-mode]').forEach(button => button.addEventListener('click', () => {
  selectedTimeMode = timeMode(button.dataset.timeMode);
  try { localStorage.setItem('hooyneypot-time-mode', selectedTimeMode); } catch { /* Storage can be disabled. */ }
  render();
}));
applyLanguage();

setInterval(() => { if (!document.hidden && !demo) refresh(); }, 30000);
refresh();

// Sidebar navigation: preserve native anchors while adding smooth scrolling and scrollspy.
const sectionLinks = [...document.querySelectorAll('aside nav a[href^="#"]')];
function activateSection(id) {
  for (const link of sectionLinks) {
    const active = link.hash === `#${id}`;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
for (const link of sectionLinks) {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
    activateSection(target.id);
    // Replace, rather than push, so section clicks do not flood browser history.
    window.history.replaceState(null, '', link.hash);
  });
}
if (typeof window !== 'undefined') {
  let scrollPending = false;
  function updateSection() {
    scrollPending = false;
    let current = 'overview';
    for (const link of sectionLinks) {
      const section = document.getElementById(link.hash.slice(1));
      if (section && section.getBoundingClientRect().top <= 140) current = section.id;
    }
    if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) current = 'about';
    activateSection(current);
  }
  window.addEventListener('scroll', () => {
    if (!scrollPending) { scrollPending = true; window.requestAnimationFrame(updateSection); }
  }, { passive: true });
  window.addEventListener('resize', updateSection);
  updateSection();
}
