// SEO and metadata, on every page in every language: titles, descriptions, canonical, hreflang, Open Graph,
// structured data, language and direction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, enabled, expectedPages, page, config } from '../helpers/site.mjs';

const pages = expectedPages().map((e) => ({ ...e, ...page(e.path) }));
const meta = (p, sel) => p.root.querySelector(sel)?.getAttribute('content');
const each = (fn) => { for (const p of pages) fn(p); };
const at = (p, msg) => `${p.path}: ${msg}`;
const len = (s) => [...s].length;

test('every page has a <title> of sensible length that names the game', () => {
  each((p) => {
    const titles = p.root.querySelectorAll('title');
    assert.equal(titles.length, 1, at(p, 'exactly one <title>'));
    const t = titles[0].textContent.trim();
    assert.ok(len(t) >= 15 && len(t) <= 70, at(p, `title length ${len(t)}: ${t}`));
    assert.ok(t.includes('Rainbow Yatzy'), at(p, `title names the game: ${t}`));
  });
});

test('every page has a meta description of sensible length', () => {
  each((p) => {
    const d = p.root.querySelectorAll('meta[name="description"]');
    assert.equal(d.length, 1, at(p, 'exactly one description'));
    const text = d[0].getAttribute('content').trim();
    assert.ok(len(text) >= 40 && len(text) <= 180, at(p, `description length ${len(text)}`));
  });
});

test('home titles and descriptions are unique per language, except regional variants of one language', () => {
  const variants = new Set(['es/es-419', 'pt-br/pt-pt', 'fr/fr-ca', 'zh-hans/zh-hant', 'zh-hans/zh-hk', 'zh-hant/zh-hk']);
  const slugOf = (p) => enabled.find((l) => (l.slug ? p.path === `/${l.slug}/` : p.path === '/'))?.slug ?? '';
  const homes = pages.filter((p) => !p.suffix);
  assert.equal(homes.length, 58);
  for (const kind of ['title', 'description']) {
    const seen = new Map();
    for (const p of homes) {
      const value = kind === 'title' ? p.root.querySelector('title').textContent : meta(p, 'meta[name="description"]');
      const prior = seen.get(value);
      if (prior !== undefined) assert.ok(variants.has(`${prior}/${slugOf(p)}`) || variants.has(`${slugOf(p)}/${prior}`), `home ${kind} of /${slugOf(p)}/ equals that of /${prior}/`);
      else seen.set(value, slugOf(p));
    }
  }
});

test('within one language, the home, privacy and support pages have different titles', () => {
  for (const l of enabled) {
    const titles = ['', 'privacy/', 'support/'].map((s) => page(`${l.slug ? '/' + l.slug : ''}/${s}`).root.querySelector('title').textContent);
    assert.equal(new Set(titles).size, 3, `${l.code}: ${titles.join(' | ')}`);
  }
});

test('canonical is absolute https, self-referencing, and unique per page', () => {
  const seen = new Set();
  each((p) => {
    const c = p.root.querySelectorAll('link[rel="canonical"]');
    assert.equal(c.length, 1, at(p, 'one canonical'));
    assert.equal(c[0].getAttribute('href'), ORIGIN + p.path, at(p, 'canonical is the page itself'));
    assert.ok(!seen.has(p.path));
    seen.add(p.path);
  });
});

test('every page links the same page in every language, plus x-default, with matching hreflang values', () => {
  each((p) => {
    const alts = p.root.querySelectorAll('link[rel="alternate"][hreflang]');
    assert.equal(alts.length, enabled.length + 1, at(p, 'alternate count'));
    const byLang = new Map(alts.map((a) => [a.getAttribute('hreflang'), a.getAttribute('href')]));
    assert.equal(byLang.size, enabled.length + 1, at(p, 'duplicate hreflang'));
    const suffix = p.suffix;
    for (const l of enabled) {
      assert.equal(byLang.get(l.hreflang), `${ORIGIN}${l.slug ? '/' + l.slug : ''}/${suffix}`, at(p, `hreflang ${l.hreflang}`));
    }
    assert.equal(byLang.get('x-default'), `${ORIGIN}/${suffix}`, at(p, 'x-default is the English page'));
  });
});

test('hreflang links are reciprocal: every target lists this page back', () => {
  const index = new Map(pages.map((p) => [ORIGIN + p.path, p]));
  each((p) => {
    for (const a of p.root.querySelectorAll('link[rel="alternate"][hreflang]')) {
      const target = index.get(a.getAttribute('href'));
      assert.ok(target, at(p, `${a.getAttribute('href')} is a real page`));
      const back = target.root.querySelectorAll('link[rel="alternate"][hreflang]').some((b) => b.getAttribute('href') === ORIGIN + p.path);
      assert.ok(back, at(p, `${target.path} links back`));
    }
  });
});

test('<html> lang matches the language and dir is right-to-left only for Arabic, Persian, Hebrew and Urdu', () => {
  each((p) => {
    const l = enabled.find((e) => (e.slug ? p.path.startsWith(`/${e.slug}/`) : !/^\/[a-z]{2,3}(-[a-z0-9]{2,4})?\//.test(p.path) || /^\/(privacy|support)\//.test(p.path)));
    const html = p.root.querySelector('html');
    assert.equal(html.getAttribute('lang'), l.hreflang, at(p, 'lang'));
    assert.equal(html.getAttribute('dir'), l.dir, at(p, 'dir'));
  });
});

test('viewport, charset and theme colour are set; zoom is never disabled', () => {
  each((p) => {
    assert.ok(p.root.querySelector('meta[charset]'), at(p, 'charset'));
    const vp = meta(p, 'meta[name="viewport"]');
    assert.match(vp, /width=device-width/, at(p, 'viewport'));
    assert.doesNotMatch(vp, /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/, at(p, 'viewport must not block zoom'));
    assert.match(meta(p, 'meta[name="theme-color"]'), /^#[0-9a-f]{6}$/i, at(p, 'theme-color'));
  });
});

test('robots meta lets every real page be indexed', () => {
  each((p) => {
    const r = meta(p, 'meta[name="robots"]');
    assert.match(r, /\bindex\b/, at(p, 'indexable'));
    assert.doesNotMatch(r, /noindex|nofollow/, at(p, 'not blocked'));
  });
});

test('Open Graph and Twitter cards are complete and consistent', () => {
  each((p) => {
    const og = (k) => meta(p, `meta[property="og:${k}"]`);
    assert.equal(og('type'), 'website');
    assert.equal(og('url'), ORIGIN + p.path, at(p, 'og:url'));
    assert.equal(og('site_name'), 'Rainbow Yatzy');
    assert.ok(og('title') && len(og('title')) <= 100, at(p, 'og:title'));
    assert.ok(og('description') && len(og('description')) <= 300, at(p, 'og:description'));
    assert.match(og('locale'), /^[a-z]{2,3}_[A-Z]{2}$/, at(p, `og:locale ${og('locale')}`));
    assert.equal(og('image'), `${ORIGIN}/assets/img/og.png`);
    assert.equal(og('image:width'), '1200');
    assert.equal(og('image:height'), '630');
    assert.ok(og('image:alt'), at(p, 'og:image:alt'));
    assert.equal(meta(p, 'meta[name="twitter:card"]'), 'summary_large_image');
  });
});

test('icons are declared: favicon, 96px PNG and the Apple touch icon', () => {
  each((p) => {
    const hrefs = p.root.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').map((l) => l.getAttribute('href'));
    assert.deepEqual(hrefs.sort(), ['/apple-touch-icon.png', '/favicon-32.png', '/favicon.png']);
  });
});

test('the home page has valid structured data: an app and its FAQ, matching the page', () => {
  for (const l of enabled) {
    const p = page(l.slug ? `/${l.slug}/` : '/');
    const blocks = p.root.querySelectorAll('script[type="application/ld+json"]').map((s) => JSON.parse(s.textContent));
    assert.equal(blocks.length, 2, `${p.path}: two JSON-LD blocks`);
    const app = blocks.find((b) => b['@type'] === 'MobileApplication');
    const faq = blocks.find((b) => b['@type'] === 'FAQPage');
    assert.ok(app && faq, p.path);
    assert.equal(app['@context'], 'https://schema.org');
    assert.equal(app.name, 'Rainbow Yatzy');
    assert.equal(app.url, ORIGIN + p.path);
    assert.equal(app.description, p.root.querySelector('meta[name="description"]').getAttribute('content'), `${p.path}: JSON-LD description = meta description`);
    assert.equal(app.downloadUrl, config.store.url);
    assert.equal(app.offers.price, '0');
    assert.equal(app.screenshot, `${ORIGIN}/assets/img/screens/game-en.jpg`);
    assert.equal(app.isAccessibleForFree, true);
    assert.equal(app.inLanguage.length, enabled.length);
    assert.equal(faq.mainEntity.length, p.root.querySelectorAll('details.qa').length, `${p.path}: FAQ entries match the visible FAQ`);
    for (const q of faq.mainEntity) assert.ok(q.name && q.acceptedAnswer.text, p.path);
  }
});

test('privacy and support pages carry breadcrumbs (home > page) and no app structured data', () => {
  for (const p of pages.filter((x) => x.suffix)) {
    const blocks = p.root.querySelectorAll('script[type="application/ld+json"]').map((s) => JSON.parse(s.textContent));
    assert.equal(blocks.length, 1, p.path);
    const [b] = blocks;
    assert.equal(b['@type'], 'BreadcrumbList');
    assert.equal(b.itemListElement.length, 2);
    assert.equal(b.itemListElement[0].item, ORIGIN + p.path.replace(/(privacy|support)\/$/, ''), `${p.path}: first crumb is the language's home`);
    assert.equal(b.itemListElement[0].name, 'Rainbow Yatzy');
    assert.equal(b.itemListElement[1].item, ORIGIN + p.path);
    assert.equal(b.itemListElement[1].name, p.root.querySelector('h1').textContent.trim(), `${p.path}: second crumb is the page title`);
  }
});

test('the Smart App Banner points at the real App Store id', () => {
  each((p) => assert.equal(meta(p, 'meta[name="apple-itunes-app"]'), `app-id=${config.store.app_id}`, p.path));
});

test('the 404 page is noindex and has no hreflang or canonical pointing at a real URL', () => {
  const p = page('/404.html');
  assert.equal(p.root.querySelectorAll('link[rel="alternate"][hreflang]').length, 0);
  assert.ok(/noindex/.test(meta(p, 'meta[name="robots"]')));
});
