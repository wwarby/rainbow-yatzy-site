// Assets and budgets: everything referenced exists, sizes stay small, data files are valid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, SITE, read, exists, walk, page, enabled, expectedPages } from '../helpers/site.mjs';
import { badgeSizes } from '../../scripts/badge-sizes.mjs';

const size = (rel) => fs.statSync(path.join(SITE, rel)).size;
const pngSize = (rel) => { const b = fs.readFileSync(path.join(SITE, rel)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('every url() in the stylesheet exists', () => {
  const css = read('assets/css/site.css');
  const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('data:') && !u.startsWith('#') && !u.startsWith('%23'));
  assert.ok(urls.length >= 8);
  for (const u of urls) assert.ok(exists(u.replace(/^\//, '').split('?')[0]), `missing ${u}`);
});

test('every font file is used by the stylesheet and every declared font file exists', () => {
  const css = read('assets/css/site.css');
  const files = fs.readdirSync(path.join(SITE, 'assets/fonts'));
  for (const f of files) assert.ok(css.includes(f), `${f} is shipped but never used`);
  for (const f of [...css.matchAll(/fonts\/([\w.-]+\.woff2)/g)].map((m) => m[1])) assert.ok(files.includes(f), f);
  assert.equal([...css.matchAll(/@font-face/g)].length >= 10, true);
});

test('all web fonts swap and are woff2; only the two Latin fonts are preloaded', () => {
  const css = read('assets/css/site.css');
  for (const block of css.match(/@font-face\s*\{[^}]*\}/g)) {
    assert.match(block, /font-display:\s*swap/);
    assert.match(block, /format\("woff2"\)/);
    assert.match(block, /unicode-range/, 'subset fonts are split by unicode-range');
  }
  const preloads = page('/').root.querySelectorAll('link[rel="preload"]').map((l) => l.getAttribute('href'));
  assert.deepEqual(preloads.sort(), ['/assets/fonts/inter-latin-wght-normal.woff2', '/assets/fonts/jost-latin-wght-normal.woff2']);
  for (const l of page('/').root.querySelectorAll('link[rel="preload"]')) assert.equal(l.getAttribute('crossorigin') !== undefined, true);
});

test('stylesheet braces balance and the scripts parse', () => {
  const css = read('assets/css/site.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(css.split('{').length, css.split('}').length, 'unbalanced braces');
  for (const f of ['site.js', 'rules.js', 'dice3d.js']) assert.doesNotThrow(() => new vm.Script(read(`assets/js/${f}`), { filename: f }), f);
});

test('the scripts use strict syntax features every supported browser has (no top-level modules, no optional chaining)', () => {
  for (const f of ['site.js', 'rules.js', 'dice3d.js']) assert.doesNotMatch(read(`assets/js/${f}`), /\?\.|\?\?|=>|\bimport\s+|\bawait\b|\blet\b|\bconst\b/, `${f}: stays ES5 like the rest`);
});

test('weight budgets: HTML, CSS, JS and fonts', () => {
  assert.ok(size('index.html') < 80_000, `home HTML ${size('index.html')} bytes`);
  for (const l of enabled) assert.ok(size(`${l.slug ? l.slug + '/' : ''}index.html`) < 130_000, `${l.code} home HTML ${size(`${l.slug ? l.slug + '/' : ''}index.html`)}`);
  assert.ok(size('assets/css/site.css') < 60_000, 'CSS');
  assert.ok(size('assets/js/site.js') + size('assets/js/rules.js') + size('assets/js/dice3d.js') < 50_000, 'JS');
  assert.ok(size('assets/img/screens/game-en.webp') < 90_000, 'hero screenshot');
  for (const f of fs.readdirSync(path.join(SITE, 'assets/fonts'))) assert.ok(size(`assets/fonts/${f}`) < 100_000, f);
  for (const f of fs.readdirSync(path.join(SITE, 'assets/img/badges'))) assert.ok(size(`assets/img/badges/${f}`) < 45_000, f);
});

test('the social card is a 1200x630 PNG and the touch icon is 180x180', () => {
  assert.deepEqual(pngSize('assets/img/og.png'), [1200, 630]);
  assert.deepEqual(pngSize('apple-touch-icon.png'), [180, 180]);
  assert.deepEqual(pngSize('favicon-32.png'), [32, 32]);
  const [w, h] = pngSize('favicon.png');
  assert.equal(w, h);
  assert.ok(w >= 96);
  assert.ok(size('assets/img/og.png') < 600_000);
});

test('the hero screenshot has the proportions the layout reserves (581x1259)', () => {
  const webp = fs.readFileSync(path.join(SITE, 'assets/img/screens/game-en.webp'));
  assert.equal(webp.subarray(0, 4).toString(), 'RIFF');
  assert.equal(webp.subarray(8, 12).toString(), 'WEBP');
  const jpg = fs.readFileSync(path.join(SITE, 'assets/img/screens/game-en.jpg'));
  assert.equal(jpg[0], 0xff);
  assert.equal(jpg[1], 0xd8);
  const html = page('/').html;
  assert.match(html, /width="581" height="1259"/);
});

test('badge sizes data matches the badge files (run node scripts/badge-sizes.mjs)', () => {
  const written = JSON.parse(fs.readFileSync(path.join(ROOT, '_data/badge_sizes.json'), 'utf8'));
  assert.deepEqual(written, badgeSizes());
});

test('every localised store badge used by a language exists', () => {
  const files = new Set(fs.readdirSync(path.join(SITE, 'assets/img/badges')));
  assert.ok(files.has('app-store-en.svg') && files.has('google-play-en.png'));
  for (const p of expectedPages().filter((e) => !e.suffix)) {
    const src = page(p.path).root.querySelector('a[data-store-link] img').getAttribute('src');
    assert.ok(exists(src.slice(1)), src);
    assert.match(src, /app-store-[A-Za-z0-9-]+\.svg$/);
  }
});

test('badge SVGs are well-formed and carry no script or external references', () => {
  for (const f of fs.readdirSync(path.join(SITE, 'assets/img/badges')).filter((x) => x.endsWith('.svg'))) {
    const svg = read(`assets/img/badges/${f}`);
    assert.match(svg, /<svg[\s>]/, f);
    assert.match(svg, /<\/svg>\s*$/, f);
    assert.doesNotMatch(svg, /<script|onload=|href="https?:/i, f);
  }
});

test('prices.json: a default, 2-letter territories, real ISO currencies, positive amounts', () => {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, '_data/prices.json'), 'utf8'));
  const currencies = new Set(Intl.supportedValuesOf('currency'));
  assert.deepEqual(t.default, { currency: 'USD', amount: 4.99 });
  const entries = Object.entries(t.prices);
  assert.ok(entries.length >= 170, `${entries.length} territories`);
  for (const [country, p] of entries) {
    assert.match(country, /^[A-Z]{2}$/);
    assert.ok(currencies.has(p.currency), `${country}: ${p.currency}`);
    assert.ok(p.amount > 0 && p.amount < 10_000_000, `${country}: ${p.amount}`);
    assert.doesNotThrow(() => new Intl.NumberFormat('en', { style: 'currency', currency: p.currency }).format(p.amount));
  }
  for (const c of ['US', 'GB', 'DE', 'FR', 'JP', 'AU', 'CA', 'BR', 'IN']) assert.ok(t.prices[c], c);
  assert.match(t.updated, /^\d{4}-\d{2}-\d{2}$/);
});

test('the price shown in the built page is the default until the script localises it', () => {
  const txt = page('/').root.querySelector('.js-price').textContent.trim();
  assert.equal(txt, '$4.99');
});

test('no file in the published site is empty, and nothing is larger than 600 KB', () => {
  for (const f of walk(SITE)) {
    const n = fs.statSync(f).size;
    assert.ok(n > 0, `${path.relative(SITE, f)} is empty`);
    if (!f.endsWith('sitemap.xml')) assert.ok(n < 600_000, `${path.relative(SITE, f)} is ${n} bytes`);
  }
});
