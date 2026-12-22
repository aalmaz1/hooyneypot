import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { translate, localeFor, supportedLanguage } from '../src/i18n.js';

test('English is the default; supported translations have safe fallbacks', () => {
  assert.equal(supportedLanguage(null), 'en');
  assert.equal(supportedLanguage('xx'), 'en');
  assert.equal(supportedLanguage('ru'), 'ru');
  assert.equal(translate('Secret probes', 'ru'), 'Поиск секретов');
  assert.equal(translate('/.env', 'ru'), '/.env');
  assert.equal(translate('Event stream', 'en'), 'Event stream');
  assert.equal(localeFor('ru'), 'ru-RU');
});

test('language switch translates static/dynamic UI and persists without resetting filters or demo', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const { document, window } = parseHTML(html);
  const saved = new Map();
  Object.assign(globalThis, {
    document, NodeFilter: { SHOW_TEXT: 4 },
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) }
  });
  const originalFetch = globalThis.fetch;
  const originalInterval = globalThis.setInterval;
  globalThis.fetch = async () => Response.json({ events: [], stats: { total: 0 }, hours: [], targets: [], updatedAt: 1796400000 });
  globalThis.setInterval = () => 0;
  const click = selector => document.querySelector(selector).dispatchEvent(new window.Event('click'));
  try {
    await import(`../src/app.js?test=${Date.now()}`);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(document.documentElement.lang, 'en');
    click('#demo');
    assert.match(document.querySelector('#events').textContent, /192\.0\.2\.xxx/);
    assert.match(document.querySelector('#events').textContent, /demo-source-/);
    click('[data-filter="secrets"]');
    click('[data-language="ru"]');
    assert.equal(document.documentElement.lang, 'ru');
    assert.equal(saved.get('hooyneypot-language'), 'ru');
    assert.equal(document.querySelector('[data-language="ru"]').getAttribute('aria-pressed'), 'true');
    assert.match(document.querySelector('h1').textContent, /Кто стучится/);
    assert.match(document.querySelector('#status').textContent, /вымышленные/);
    assert.equal(document.querySelector('.radar-metrics div:nth-child(2) dt').textContent, 'Записано · всего');
    assert.match(document.querySelector('#events').textContent, /Германия/);
    assert.match(document.querySelector('#events').textContent, /Поиск файла окружения/);
    assert.match(document.querySelector('#demo').textContent, /Реальные события/);
    assert.equal(document.querySelector('[data-filter="secrets"]').classList.contains('selected'), true);
    click('[data-language="en"]');
    assert.match(document.querySelector('#status').textContent, /simulated/);
    assert.match(document.querySelector('#events').textContent, /Germany/);
    assert.match(document.querySelector('#demo').textContent, /Real events/);
    click('[data-language="ru"]');
    click('#demo');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.match(document.querySelector('#demo').textContent, /Демо-режим/);
    assert.match(document.querySelector('#events').textContent, /В этой категории/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setInterval = originalInterval;
    delete globalThis.document;
    delete globalThis.NodeFilter;
    delete globalThis.localStorage;
  }
});

test('the actual browser bundle initializes controls without module imports, including blocked storage', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  assert.match(html, /src="\/app\.bundle\.js\?v=14" defer/);
  assert.doesNotMatch(bundle, /^import /m);
  const { document, window } = parseHTML(html);
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const run = new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle);
  run(document, { SHOW_TEXT: 4 }, storage, async () => { throw new Error('offline'); }, () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  document.querySelector('[data-language="ru"]').dispatchEvent(new window.Event('click'));
  assert.match(document.querySelector('h1').textContent, /Кто стучится/);
  assert.match(document.querySelector('#status').textContent, /Нет соединения/);
  document.querySelector('[data-language="en"]').dispatchEvent(new window.Event('click'));
  assert.match(document.querySelector('h1').textContent, /Who’s knocking/);
});

test('precise historical subtype is rendered and translated without changing its recorded filter group', async () => {
  const { document, window } = parseHTML(await readFile(new URL('../public/index.html', import.meta.url), 'utf8'));
  const bundle = await readFile(new URL('../public/app.bundle.js', import.meta.url), 'utf8');
  const data = { events: [{ category: 'unknown', event_type: 'phpunit', classification_basis: 'stored_pattern', target: '/[unclassified]', path_hint: '/vendor/phpunit/…', created_at: 1796400000, country: 'XX', method: 'GET' }], stats: { total: 1 }, hours: [], targets: [], updatedAt: 1796400000 };
  new Function('document', 'NodeFilter', 'localStorage', 'fetch', 'setInterval', bundle)(document, { SHOW_TEXT: 4 }, { getItem: () => null, setItem() {} }, async () => Response.json(data), () => 0);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(document.querySelector('#events').textContent, /PHPUnit probe/);
  assert.match(document.querySelector('#events').textContent, /Identified from saved pattern/);
  document.querySelector('[data-language="ru"]').dispatchEvent(new window.Event('click'));
  assert.match(document.querySelector('#events').textContent, /Поиск PHPUnit/);
  document.querySelector('[data-filter="unknown"]').dispatchEvent(new window.Event('click'));
  assert.equal(document.querySelector('#event-count').textContent, '1');
  document.querySelector('[data-filter="services"]').dispatchEvent(new window.Event('click'));
  assert.equal(document.querySelector('#event-count').textContent, '0');
});
