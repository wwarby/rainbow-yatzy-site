// Layout at every screen size and in every language: nothing overflows sideways, nothing is clipped, the call to action stays reachable.
import { test, expect } from './fixtures.mjs';
import { enabled } from '../helpers/site.mjs';

const SIZES = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [600, 900], [768, 1024], [820, 1180], [1024, 768], [1180, 820], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];

async function overflowReport(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('main *, header *, footer *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      // Decorative and clipped things may extend past the edge: ignore anything that has an ancestor clipping it.
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a);
        if (/(hidden|clip|auto|scroll)/.test(o.overflowX) || (o.position === 'fixed')) { clipped = true; break; }
      }
      if (clipped || el.closest('[aria-hidden="true"]')) continue;
      bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} [${Math.round(r.left)}..${Math.round(r.right)}] of ${vw}`);
    }
    return { scroll: document.documentElement.scrollWidth - vw, bad: bad.slice(0, 6) };
  });
}

test.describe('the home page at every common size', () => {
  test.skip(({ isMobile, browserName }) => isMobile || browserName !== 'chromium', 'the size sweep runs once, in desktop Chromium; each device project checks its own size in smoke tests below');
  for (const [w, h] of SIZES) {
    test(`${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')));
      const r = await overflowReport(page);
      expect(r.scroll, 'horizontal scroll').toBeLessThanOrEqual(0);
      expect(r.bad, 'elements past the edge').toEqual([]);
      // The headline fits, and the download button is on the first screen or reachable by a short scroll.
      const h1 = await page.locator('h1').boundingBox();
      expect(h1.x).toBeGreaterThanOrEqual(0);
      expect(h1.x + h1.width).toBeLessThanOrEqual(w + 1);
      const cta = await page.locator('.hero a[data-store-link]').boundingBox();
      expect(cta.width).toBeGreaterThan(100);
      expect(cta.y).toBeLessThan(h * 1.6);
      // Sticky header never covers more than a quarter of the screen.
      const header = await page.locator('header.nav').boundingBox();
      expect(header.height).toBeLessThan(h * 0.25);
      // Hero copy and phone do not overlap on wide layouts.
      if (w >= 1000) {
        const copy = await page.locator('.hero__copy').boundingBox();
        const phone = await page.locator('.phone').boundingBox();
        expect(copy.x + copy.width, 'hero text runs under the phone').toBeLessThanOrEqual(phone.x + 8);
      }
    });
  }
  test('text is never clipped inside buttons, prices, tiles and plates', async ({ page }) => {
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/#pricing');
      await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')));
      await page.waitForTimeout(250);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('.btn, .plan__price, .tile__label, .tray__plate, .score-chip, .nav__cta')]
        .filter((e) => e.getBoundingClientRect().width && (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible'))
        .map((e) => e.className + ': ' + e.textContent.trim().slice(0, 30)));
      expect(clipped, `${w}px`).toEqual([]);
    }
  });
});

test.describe('every language fits on small, medium and large screens', () => {
  test.skip(({ isMobile, browserName }) => isMobile || browserName !== 'chromium', 'language sweep runs once, in desktop Chromium');
  for (const l of enabled) {
    test(`${l.code}`, async ({ page }) => {
      for (const [w, h] of [[320, 640], [768, 1024], [1280, 800]]) {
        await page.setViewportSize({ width: w, height: h });
        for (const suffix of w === 320 ? ['', 'privacy/', 'support/'] : ['']) {
          await page.goto(`${l.slug ? '/' + l.slug : ''}/${suffix}`);
          await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')));
          await page.waitForTimeout(120);
          const r = await overflowReport(page);
          expect(r.scroll, `${l.code}/${suffix} at ${w}: horizontal scroll`).toBeLessThanOrEqual(0);
          expect(r.bad, `${l.code}/${suffix} at ${w}: elements past the edge`).toEqual([]);
        }
      }
      // The score boxes keep their words inside them on a phone.
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`${l.slug ? '/' + l.slug : ''}/#play`);
      await page.waitForTimeout(250);
      const tooWide = await page.evaluate(() => [...document.querySelectorAll('.tile__label')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.parentElement.clientWidth + 1; }).map((e) => e.textContent));
      expect(tooWide, `${l.code}: tile labels wider than their box`).toEqual([]);
    });
  }
});

test.describe('the header stays on one tidy row in every language', () => {
  test.skip(({ isMobile, browserName }) => isMobile || browserName !== 'chromium', 'runs once, in desktop Chromium');
  for (const l of enabled) {
    test(`${l.code}`, async ({ page }) => {
      for (const [w, h] of [[921, 700], [1024, 768], [1180, 820], [1280, 800], [1281, 800], [1366, 768], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(`${l.slug ? '/' + l.slug : ''}/`);
        const r = await page.evaluate(() => {
          const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top / 4))).size; };
          const wrapped = [...document.querySelectorAll('header.nav .nav__links a, header.nav .nav__cta, header.nav .brand__name')].filter((e) => e.getBoundingClientRect().width && e.offsetParent && lines(e) > 1).map((e) => e.textContent.trim());
          return { height: document.querySelector('header.nav').getBoundingClientRect().height, wrapped, scroll: document.documentElement.scrollWidth - innerWidth };
        });
        expect(r.height, `${l.code} at ${w}: header height`).toBeLessThanOrEqual(80);
        expect(r.wrapped, `${l.code} at ${w}: wrapped header text`).toEqual([]);
        expect(r.scroll).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe('on the device in this project', () => {
  test('the home page, privacy and support fit the screen and the main buttons are comfortable to tap', async ({ page, isMobile }) => {
    for (const path of ['/', '/privacy/', '/support/']) {
      await page.goto(path);
      await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')));
      const r = await overflowReport(page);
      expect(r.scroll, `${path} horizontal scroll`).toBeLessThanOrEqual(0);
      expect(r.bad).toEqual([]);
    }
    await page.goto('/');
    if (isMobile) {
      const small = await page.evaluate(() => [...document.querySelectorAll('a.btn, button.btn, a.store-badge, summary, .tile, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 36 || r.width < 36); }).map((e) => `${e.tagName}.${String(e.className).split(' ')[0]} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
      expect(small, 'tap targets under 36 CSS px').toEqual([]);
    }
  });
  test('the hero is laid out without the page jumping while it loads (no layout shift)', async ({ page }) => {
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.02);
  });
});
