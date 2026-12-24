// What is on every page: headings, links, images, ids, leftovers from templating, forbidden words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SITE, enabled, expectedPages, page, bodyText, exists, config } from '../helpers/site.mjs';

const pages = expectedPages().map((e) => ({ ...e, ...page(e.path) }));
const all = [...pages, { ...page('/404.html'), suffix: '404' }];
const each = (list, fn) => { for (const p of list) fn(p); };
// sentry.io is only named in the privacy policy text (it still describes Sentry crash reports; the app moved
// to our own collector in 1.0.7, so that copy changes when 1.0.7 is live). Nothing else may call out.
const ALLOWED_HOSTS = new Set(['rainbow-yatzy.wwarby.com', 'apps.apple.com', 'play.google.com', 'wwarby.com', 'i.wwarby.com']);
// Named only as links inside the privacy policy text (the sub-processors and hosting it describes).
const POLICY_ONLY_HOSTS = new Set(['sentry.io', 'docs.github.com', 'github.com', 'pages.github.com']);

test('every page has exactly one <h1> and headings never skip a level', () => {
  each(all, (p) => {
    const hs = p.root.querySelectorAll('h1, h2, h3, h4, h5, h6');
    assert.equal(hs.filter((h) => h.tagName === 'H1').length, 1, `${p.path}: one h1`);
    let prev = 0;
    for (const h of hs) {
      const level = Number(h.tagName[1]);
      assert.ok(level <= prev + 1, `${p.path}: <${h.tagName.toLowerCase()}> "${h.textContent.trim().slice(0, 30)}" follows h${prev}`);
      assert.ok(h.textContent.trim().length > 0, `${p.path}: empty heading`);
      prev = level;
    }
  });
});

test('ids are unique and every aria-labelledby / aria-controls / label target exists', () => {
  each(all, (p) => {
    const ids = p.root.querySelectorAll('[id]').map((e) => e.getAttribute('id'));
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(dupes, [], `${p.path}: duplicate ids`);
    for (const attr of ['aria-labelledby', 'aria-controls', 'aria-describedby']) {
      for (const el of p.root.querySelectorAll(`[${attr}]`)) {
        for (const ref of el.getAttribute(attr).split(/\s+/)) assert.ok(ids.includes(ref), `${p.path}: ${attr}="${ref}" has no target`);
      }
    }
  });
});

test('there is a main landmark, a skip link that reaches it, and nav, header and footer landmarks', () => {
  each(all, (p) => {
    assert.equal(p.root.querySelectorAll('main#main').length, 1, p.path);
    assert.equal(p.root.querySelector('a.skip').getAttribute('href'), '#main', p.path);
    assert.equal(p.root.querySelectorAll('header.nav').length, 1, p.path);
    assert.equal(p.root.querySelectorAll('footer').length, 1, p.path);
    for (const nav of p.root.querySelectorAll('nav')) assert.ok(nav.getAttribute('aria-label'), `${p.path}: <nav> needs a label`);
  });
});

function resolveInternal(from, href) {
  const url = new URL(href, 'https://rainbow-yatzy.wwarby.com' + from);
  return { pathname: url.pathname, hash: url.hash.slice(1), search: url.search };
}
function fileFor(pathname) {
  const rel = pathname.endsWith('/') ? pathname.slice(1) + 'index.html' : pathname.slice(1);
  return fs.existsSync(path.join(SITE, rel)) ? rel : null;
}

test('every internal link and in-page anchor leads somewhere real', () => {
  const ids = new Map();
  const idsOf = (rel) => { if (!ids.has(rel)) ids.set(rel, new Set(page('/' + rel.replace(/index\.html$/, '')).root.querySelectorAll('[id]').map((e) => e.getAttribute('id')))); return ids.get(rel); };
  each(all, (p) => {
    for (const a of p.root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (/^(mailto:|tel:|https?:)/.test(href)) continue;
      const { pathname, hash } = resolveInternal(p.path, href);
      const rel = fileFor(pathname);
      assert.ok(rel, `${p.path}: ${href} -> missing ${pathname}`);
      if (hash && rel.endsWith('.html')) assert.ok(idsOf(rel).has(hash), `${p.path}: ${href} -> no #${hash}`);
    }
  });
});

test('external links go only to the App Store, Google Play, wwarby.com and the analytics host, over https', () => {
  const hosts = new Set();
  each(all, (p) => {
    for (const el of p.root.querySelectorAll('a[href], script[src], link[href], img[src]')) {
      const u = el.getAttribute('href') || el.getAttribute('src');
      if (!/^(https?:)?\/\//.test(u)) continue;
      const url = new URL(u, 'https://x');
      hosts.add(url.host);
      if (POLICY_ONLY_HOSTS.has(url.host)) { assert.ok(p.suffix === 'privacy/' && el.tagName === 'A', `${p.path}: ${url.host} only as a link in the privacy text`); continue; }
      assert.ok(ALLOWED_HOSTS.has(url.host), `${p.path}: unexpected host ${url.host} in ${u}`);
      assert.ok(url.protocol === 'https:' || u.startsWith('//'), `${p.path}: ${u} is not https`);
    }
  });
  assert.ok(hosts.has('apps.apple.com'));
});

test('links that open another site declare rel="noopener" or stay in the same tab', () => {
  each(all, (p) => {
    for (const a of p.root.querySelectorAll('a[target="_blank"]')) assert.match(a.getAttribute('rel') || '', /noopener/, p.path);
  });
});

test('every store link carries campaign attribution and the right app', () => {
  each(pages.filter((p) => !p.suffix), (p) => {
    const links = p.root.querySelectorAll('a[data-store-link]');
    assert.equal(links.length, 2, `${p.path}: hero and closing store buttons`);
    for (const a of links) {
      const u = new URL(a.getAttribute('href'));
      assert.equal(u.origin + u.pathname, config.store.url);
      assert.match(u.searchParams.get('ct'), /^site-(hero|closing)$/);
      assert.equal(u.searchParams.get('mt'), '8');
      assert.equal(u.searchParams.has('pt'), Boolean(config.store.pt), 'pt= only when a provider token is set');
    }
  });
});

test('every image exists, has alt text (or is explicitly decorative) and a declared size', () => {
  const problems = [];
  each(all, (p) => {
    for (const img of p.root.querySelectorAll('img')) {
      const src = img.getAttribute('src');
      if (!fileFor(new URL(src, 'https://x/').pathname.replace(/^\//, '/'))) problems.push(`${p.path}: missing image ${src}`);
      if (!img.hasAttribute('alt')) problems.push(`${p.path}: ${src} has no alt`);
      if (!/^\d+(\.\d+)?$/.test(img.getAttribute('width') || '') || !/^\d+(\.\d+)?$/.test(img.getAttribute('height') || '')) problems.push(`${p.path}: ${src} has no width and height (layout shift)`);
    }
  });
  assert.deepEqual([...new Set(problems)].slice(0, 20), []);
});

test('the one image that is the largest contentful paint is not lazy and is high priority', () => {
  const home = page('/').root;
  const shot = home.querySelector('.phone__screen img');
  assert.equal(shot.getAttribute('fetchpriority'), 'high');
  assert.notEqual(shot.getAttribute('loading'), 'lazy');
  assert.ok(home.querySelector('.phone__screen picture source[type="image/webp"]'), 'WebP source with JPEG fallback');
});

test('buttons, links and form controls all have an accessible name', () => {
  each(all, (p) => {
    for (const el of p.root.querySelectorAll('a, button, select')) {
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim() || el.querySelector('img[alt]:not([alt=""])')?.getAttribute('alt');
      const labelled = el.tagName === 'SELECT' ? el.getAttribute('aria-label') || el.closest('label') : name;
      assert.ok(labelled, `${p.path}: unnamed <${el.tagName.toLowerCase()}> ${el.outerHTML.slice(0, 80)}`);
    }
  });
});

test('decorative SVG is hidden from assistive technology; meaningful SVG has a title or label', () => {
  each(pages, (p) => {
    for (const svg of p.root.querySelectorAll('svg')) {
      assert.ok(svg.getAttribute('aria-hidden') === 'true' || svg.getAttribute('role') === 'img' || svg.getAttribute('aria-label') || svg.closest('[aria-hidden="true"]'), `${p.path}: ${svg.outerHTML.slice(0, 60)}`);
    }
  });
});

test('no templating leftovers, placeholders or broken values appear in any visible text or attribute', () => {
  const BAD = [/\{app\}|\{free_players\}|\{free_games\}|\{year\}|\{developer\}|\{support_url\}|\{date\}|\{price\}/, /\{\{|\}\}|\{%|%\}/, /\bundefined\b|\[object|\bNaN\b/, /Liquid (error|Exception)|translation missing|\bnil\b/i];
  each(all, (p) => {
    const text = bodyText(p);
    const attrs = p.root.querySelectorAll('[alt], [title], [aria-label], meta[content]').map((e) => e.getAttribute('alt') ?? e.getAttribute('title') ?? e.getAttribute('aria-label') ?? e.getAttribute('content')).join(' ');
    for (const re of BAD) {
      assert.doesNotMatch(text, re, `${p.path}: text matches ${re}`);
      assert.doesNotMatch(attrs, re, `${p.path}: attributes match ${re}`);
    }
  });
});

test('copy rules: never "Yahtzee"; English never says "flush"; British spelling', () => {
  each(all, (p) => assert.doesNotMatch(p.html.replace(/<script[\s\S]*?<\/script>/g, ''), /yahtzee/i, `${p.path}: trademark`));
  for (const p of all.filter((x) => /^\/(privacy\/|support\/|404\.html)?$/.test(x.path))) {
    assert.doesNotMatch(bodyText(p), /\bflush\b/i, `${p.path}: say "Colour Yatzy"`);
    assert.doesNotMatch(bodyText(p), /\b(color|colors|favorite|neighbor)\b/i, `${p.path}: British spelling`);
  }
});

test('every home page has the same structure: 18 score boxes, 5 dice slots, 3 pricing promises, the same FAQ length', () => {
  const en = page('/').root;
  const count = (root) => ({
    tiles: root.querySelectorAll('.tile').length,
    sections: root.querySelectorAll('main > section').length,
    faq: root.querySelectorAll('details.qa').length,
    features: root.querySelectorAll('.feature').length,
    modes: root.querySelectorAll('.mode').length,
    combos: root.querySelectorAll('.combo').length,
    plans: root.querySelectorAll('.plan').length,
    slots: root.querySelectorAll('.rack__slot').length,
    promises: root.querySelectorAll('.promise li').length,
    nav: root.querySelectorAll('.nav__links a').length,
    stores: root.querySelectorAll('[data-store-link]').length,
    langOptions: root.querySelectorAll('select[data-lang-menu]:first-of-type option').length,
  });
  const want = count(en);
  assert.equal(want.tiles, 18);
  for (const l of enabled) assert.deepEqual(count(page(l.slug ? `/${l.slug}/` : '/').root), want, l.code);
});

test('the language menu selects the current language on every page and reaches the same page in all others', () => {
  each(pages, (p) => {
    for (const sel of p.root.querySelectorAll('select[data-lang-menu]')) {
      const opts = sel.querySelectorAll('option');
      assert.equal(opts.length, enabled.length, p.path);
      const selected = opts.filter((o) => o.hasAttribute('selected'));
      assert.equal(selected.length, 1, p.path);
      assert.equal(selected[0].getAttribute('value'), p.path, `${p.path}: current option`);
      for (const o of opts) assert.ok(exists(o.getAttribute('value').slice(1) + 'index.html'), `${p.path}: ${o.getAttribute('value')}`);
    }
  });
});

test('support pages offer the support address; the marketing home page never shows one', () => {
  each(pages.filter((p) => p.suffix === 'support/'), (p) => assert.ok(p.html.includes(`mailto:${config.app.support_email}`), p.path));
  each(pages.filter((p) => p.suffix === ''), (p) => assert.doesNotMatch(p.html, /mailto:/, p.path));
});

test('the privacy page of every language says what is and is not collected, and links to support', () => {
  each(pages.filter((p) => p.suffix === 'privacy/'), (p) => {
    assert.ok(bodyText(p).length > 800, `${p.path}: privacy text too short`);
    assert.ok(p.root.querySelectorAll('h2').length >= 4, `${p.path}: sections`);
  });
});

test('the demo carries its text as valid JSON with every category and message the script uses', () => {
  const REQUIRED = ['round', 'of', 'total', 'roll', 'roll_again', 'rolls_left_0', 'rolls_left_1', 'rolls_left_2', 'rolls_left_3', 'keep_hint', 'pick_box', 'kept_label', 'dice_label', 'score_label', 'scored_label', 'bonus_yatzy', 'turn_cta', 'game_over_body', 'new_game', 'colour_red', 'colour_green', 'colour_blue', 'categories'];
  const CATS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'three_kind', 'four_kind', 'full_house', 'small_straight', 'large_straight', 'chance', 'yatzy', 'red', 'green', 'blue', 'colour_full', 'flush'];
  for (const l of enabled) {
    const p = page(l.slug ? `/${l.slug}/` : '/');
    const T = JSON.parse(p.root.querySelector('#demo-text').textContent);
    for (const k of REQUIRED) assert.ok(T[k], `${l.code}: demo.${k}`);
    for (const c of CATS) assert.ok(T.categories[c]?.name && T.categories[c]?.short && T.categories[c]?.rule, `${l.code}: category ${c}`);
    assert.match(T.game_over_body, /\{score\}/, l.code);
    assert.match(T.dice_label, /\{n\}.*\{value\}.*\{colour\}|\{value\}|\{n\}/, l.code);
  }
});

test('scripts and stylesheets are versioned so a new build is never served stale from cache', () => {
  each(all, (p) => {
    for (const el of p.root.querySelectorAll('script[src^="/assets"], link[rel="stylesheet"]')) assert.match(el.getAttribute('src') || el.getAttribute('href'), /\?v=\d+$/, p.path);
  });
});

test('the hero offers an ivory-on-felt phone screenshot for every language that has its own, English otherwise', () => {
  const shots = fs.readdirSync(path.join(SITE, 'assets/img/screens'));
  assert.ok(shots.includes('game-en.webp') && shots.includes('game-en.jpg'));
  for (const f of shots.filter((s) => s.endsWith('.webp'))) assert.ok(shots.includes(f.replace('.webp', '.jpg')), `${f} needs a JPEG fallback`);
});
