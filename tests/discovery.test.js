import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import { onRequest } from '../functions/_middleware.js';
import { json } from '../lib/honeypot.js';
const origin = 'https://hooyneypot.pages.dev';
const pages = [['index.html', '/'], ['experiment.html', '/experiment'], ['decoys.html', '/decoys']];
const read = name => readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');

test('public landing pages have distinct, coherent crawlable metadata and content', async () => {
  const titles = new Set(), descriptions = new Set();
  for (const [file, path] of pages) {
    const { document } = parseHTML(await read(file));
    const title = document.querySelector('title').textContent;
    const description = document.querySelector('meta[name="description"]').content;
    titles.add(title); descriptions.add(description);
    assert.ok(title.length > 15);
    assert.ok(description.length > 60);
    assert.equal(document.querySelectorAll('h1').length, 1);
    assert.equal(document.querySelector('link[rel="canonical"]').getAttribute('href'), origin + path);
    assert.equal(document.querySelector('meta[property="og:url"]').content, origin + path);
    assert.equal(document.querySelector('meta[property="og:title"]').content, title);
    assert.equal(document.querySelector('meta[property="og:image"]').content, origin + '/og-image.png');
    assert.equal(document.querySelector('meta[property="og:image:width"]').content, '1200');
    assert.equal(document.querySelector('meta[property="og:image:height"]').content, '630');
    assert.equal(document.querySelector('meta[name="twitter:card"]').content, 'summary_large_image');
    assert.equal(document.querySelector('meta[name="twitter:image"]').content, origin + '/og-image.png');
    assert.equal(document.querySelector('meta[name="twitter:description"]').content, description);
    assert.ok(document.querySelector('a[href="/experiment"]'));
    assert.ok(document.querySelector('a[href="/decoys"]'));
    if (path !== '/') {
      assert.ok(document.querySelector('main').textContent.length > 1800);
      assert.equal(document.querySelectorAll('script').length, 0, 'Research content must not depend on JS');
    }
  }
  assert.equal(titles.size, pages.length);
  assert.equal(descriptions.size, pages.length);
});

test('sitemap lists only educational landing pages; discovery files bypass Functions', async () => {
  const sitemap = await read('sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(urls, pages.map(([, path]) => origin + path));
  const robots = await read('robots.txt');
  assert.match(robots, /Allow: \/\n/);
  assert.match(robots, /Disallow: \/api\//);
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
  const routes = JSON.parse(await read('_routes.json'));
  for (const path of ['/experiment', '/decoys', '/sitemap.xml', '/og-image.png']) assert.ok(routes.exclude.includes(path));
  const og = await readFile(new URL('../public/og-image.png', import.meta.url));
  assert.equal(og.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(og.readUInt32BE(16), 1200);
  assert.equal(og.readUInt32BE(20), 630);
  const fallback = parseHTML(await read('404.html')).document;
  assert.match(fallback.querySelector('meta[name="robots"]').content, /noindex/);
});

test('API and decoy responses request no indexing without changing safe decoy behavior', async () => {
  assert.equal(json({}).headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const response = await onRequest({ request: new Request(origin + '/.env'), env: {} });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(await response.text(), 'Not found');
});

test('dashboard header only contains language controls, while event timestamps offer local and UTC display', async () => {
  const { document } = parseHTML(await read('index.html'));
  const header = document.querySelector('header');
  assert.doesNotMatch(header.textContent, /CLOUDFLARE EDGE|UTC/);
  assert.ok(header.querySelector('[data-language="en"]'));
  assert.ok(header.querySelector('[data-language="ru"]'));
  assert.ok(document.querySelector('#event-time-heading'));
  assert.ok(document.querySelector('[data-time-mode="local"]'));
  assert.ok(document.querySelector('[data-time-mode="utc"]'));
});
