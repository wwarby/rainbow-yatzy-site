// The shape of the built site: which pages exist, the sitemap, robots, CNAME and the config the rest relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, SITE, ORIGIN, enabled, languages, expectedPages, page, read, exists, walk, config, i18n } from '../helpers/site.mjs';

test('there are 58 enabled languages with unique codes, slugs and hreflang values', () => {
  assert.equal(enabled.length, 58);
  for (const key of ['code', 'slug', 'hreflang']) {
    const values = enabled.map((l) => l[key]);
    assert.equal(new Set(values).size, values.length, `duplicate ${key}`);
  }
  assert.equal(enabled.filter((l) => l.slug === '').length, 1, 'only English lives at the root');
  assert.equal(enabled[0].code, 'en');
});

test('every language row has a name, a direction and a translation file', () => {
  for (const l of languages) {
    assert.ok(l.name, l.code);
    assert.ok(['ltr', 'rtl'].includes(l.dir), l.code);
    assert.ok(fs.existsSync(path.join(ROOT, '_data/i18n', `${l.code}.yml`)), `missing _data/i18n/${l.code}.yml`);
  }
  assert.deepEqual(languages.filter((l) => l.dir === 'rtl').map((l) => l.code).sort(), ['ar', 'fa', 'he', 'ur']);
});

test('slugs are lower-case URL-safe folders', () => {
  for (const l of enabled) assert.match(l.slug, /^([a-z]{2,3}(-[a-z0-9]{2,4})?)?$/, l.code);
});

test('every language has its home, privacy and support page built', () => {
  for (const p of expectedPages()) assert.ok(exists(p.path.slice(1) + 'index.html'), `missing ${p.path}`);
});

test('nothing is built that is not in the language list (no stray language folders)', () => {
  const slugs = new Set(enabled.map((l) => l.slug).filter(Boolean));
  const folders = fs.readdirSync(SITE, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  const known = new Set(['assets', 'privacy', 'support', 'contact-worker', ...slugs]);
  const stray = folders.filter((f) => !known.has(f) && !f.startsWith('_') && f !== 'scripts' && f !== 'node_modules');
  assert.deepEqual(stray, []);
});

test('there is exactly one 404 page and it is not indexable', () => {
  const p = page('/404.html');
  assert.match(p.html, /<meta name="robots" content="noindex">/);
  assert.equal(p.root.querySelectorAll('h1').length, 1);
});

test('sitemap lists every page exactly once, with absolute https URLs, and nothing else', () => {
  const xml = read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const want = expectedPages().map((p) => ORIGIN + p.path);
  assert.equal(new Set(locs).size, locs.length, 'duplicate <loc>');
  assert.deepEqual([...locs].sort(), [...want].sort());
});

test('every sitemap entry carries the full set of hreflang alternates for its own page', () => {
  const xml = read('sitemap.xml');
  const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  assert.equal(entries.length, 58 * 3);
  for (const e of entries) {
    const loc = e.match(/<loc>([^<]+)/)[1];
    const alts = [...e.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)];
    assert.equal(alts.length, 58, loc);
    assert.ok(alts.some(([, , href]) => href === loc), `${loc} lists itself`);
    const suffix = loc.replace(/^https:\/\/[^/]+\/(?:[a-z]{2,3}(?:-[a-z0-9]{2,4})?\/)?/, '');
    for (const [, , href] of alts) assert.ok(href.endsWith('/' + suffix), `${loc}: ${href} is the same page in another language`);
  }
});

test('sitemap dates, if present, are not a lie: no <lastmod> that changes on every build', () => {
  assert.doesNotMatch(read('sitemap.xml'), /<lastmod>/, 'lastmod = build time for every URL is noise; omit it');
});

test('robots.txt allows crawling and points at the sitemap', () => {
  const txt = read('robots.txt');
  assert.match(txt, /^User-agent: \*$/m);
  assert.match(txt, /^Allow: \/$/m);
  assert.doesNotMatch(txt, /^Disallow: \/\s*$/m);
  assert.match(txt, new RegExp(`^Sitemap: ${ORIGIN}/sitemap\\.xml$`, 'm'));
});

test('CNAME and site URL agree', () => {
  assert.equal(read('CNAME').trim(), 'rainbow-yatzy.wwarby.com');
  assert.equal(config.url, ORIGIN);
});

test('site config the pages depend on is sane', () => {
  assert.equal(config.store.app_id, 6843219615);
  assert.equal(config.store.url, `https://apps.apple.com/app/id${config.store.app_id}`);
  assert.match(config.app.support_email, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  assert.equal(config.default_lang, 'en');
  assert.ok(config.free.players >= 1 && config.free.games_per_day >= 1);
});

test('favicons and touch icon exist and are real images', () => {
  for (const f of ['favicon.ico', 'favicon.png', 'favicon-32.png', 'apple-touch-icon.png']) {
    const buf = fs.readFileSync(path.join(SITE, f));
    assert.ok(buf.length > 500, f);
  }
  const png = (f) => fs.readFileSync(path.join(SITE, f)).subarray(0, 8).toString('hex');
  for (const f of ['favicon.png', 'favicon-32.png', 'apple-touch-icon.png']) assert.equal(png(f), '89504e470d0a1a0a', f);
});

test('the built site ships no source-only junk', () => {
  const files = walk(SITE).map((f) => path.relative(SITE, f));
  const junk = files.filter((f) => /(^|\/)(\.DS_Store|Gemfile(\.lock)?|node_modules|package(-lock)?\.json|tests|\.github)(\/|$)/.test(f));
  assert.deepEqual(junk, []);
});

test('English pages carry no language prefix and English is the x-default', () => {
  const home = page('/');
  assert.match(home.html, /hreflang="x-default" href="https:\/\/rainbow-yatzy\.wwarby\.com\/"/);
  assert.equal(i18n('en').meta.locale.length > 0, true);
});
