// Core Web Vitals and weight, measured in the browser: layout shift, largest paint, blocking time, requests and bytes.
import { test, expect } from './fixtures.mjs';

const probe = () => {
  window.__perf = { cls: 0, lcp: 0, lcpEl: '', longTasks: [] };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { const e = l.getEntries().at(-1); window.__perf.lcp = e.startTime; window.__perf.lcpEl = e.element ? e.element.tagName + '.' + String(e.element.className).split(' ')[0] : ''; }).observe({ type: 'largest-contentful-paint', buffered: true });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.longTasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not in Firefox or Safari */ }
};

async function load(page, path = '/') {
  await page.addInitScript(probe);
  await page.goto(path);
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500); // idle work (the 3D dice) happens here
}

async function scrollThrough(page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const view = page.viewportSize().height;
  for (let y = 0; y < height; y += Math.round(view * 0.7)) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(120);
  }
}

test('no layout shift while loading and scrolling the whole home page', async ({ page }) => {
  await load(page);
  await scrollThrough(page);
  await page.waitForTimeout(500);
  const { cls } = await page.evaluate(() => window.__perf);
  expect(cls, 'cumulative layout shift').toBeLessThan(0.02);
});

test('the largest contentful paint comes early and is the headline text or the hero screenshot', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'LCP is reported by Chromium only');
  await load(page);
  const { lcp, lcpEl } = await page.evaluate(() => window.__perf);
  expect(lcp, `LCP ${lcpEl}`).toBeLessThan(2000);
  expect(lcpEl).toMatch(/^(P|H1|IMG|SPAN|DIV)\./);
});

test('the main thread is never blocked for long during load (total blocking time)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'long tasks are reported by Chromium only');
  await load(page);
  const { longTasks } = await page.evaluate(() => window.__perf);
  const tbt = longTasks.reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
  const worst = Math.max(0, ...longTasks.map(([, d]) => d));
  // Software-rendered WebGL in a headless test browser is much slower than any phone's GPU, so the limits leave room for that.
  expect(tbt, `TBT ${Math.round(tbt)}ms, tasks ${JSON.stringify(longTasks.map(([s, d]) => [Math.round(s), Math.round(d)]))}`).toBeLessThan(400);
  expect(worst, 'longest task').toBeLessThan(350);
});

test('first load is light: few requests, small payload, and only the fonts the page needs', async ({ page }) => {
  const urls = [];
  page.on('requestfinished', async (r) => urls.push([r.url(), (await r.sizes()).responseBodySize]));
  await page.goto('/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
  const local = urls.filter(([u]) => new URL(u).origin === new URL(page.url()).origin);
  const bytes = local.reduce((a, [, n]) => a + n, 0);
  expect(local.length, local.map(([u]) => u).join('\n')).toBeLessThanOrEqual(22);
  expect(bytes, 'uncompressed bytes on first load').toBeLessThan(450_000);
  const fonts = local.filter(([u]) => u.endsWith('.woff2')).map(([u]) => u.split('/').pop());
  expect(fonts.sort(), 'English home page loads only Latin fonts').toEqual(['fraunces-latin-wght-normal.woff2', 'inter-latin-wght-normal.woff2', 'jost-latin-wght-normal.woff2'].filter((f) => fonts.includes(f)));
  expect(fonts).not.toContain('inter-cyrillic-wght-normal.woff2');
});

test('a non-Latin language loads its own font subset and nothing from the Cyrillic or Greek files', async ({ page }) => {
  const fonts = [];
  page.on('requestfinished', (r) => { if (r.url().endsWith('.woff2')) fonts.push(r.url().split('/').pop()); });
  await page.goto('/ja/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(800);
  for (const f of fonts) expect(f).not.toMatch(/cyrillic|greek|vietnamese/);
});

test('the hero image is discoverable at once (in the HTML, not injected) and fonts are preloaded', async ({ request, baseURL }) => {
  const html = await (await request.get(baseURL + '/')).text();
  expect(html).toMatch(/<img[^>]+game-en\.jpg[^>]+fetchpriority="high"/);
  expect(html.match(/<link rel="preload"[^>]+as="font"/g)).toHaveLength(2);
  expect(html).not.toMatch(/<script(?![^>]*\b(defer|async|type="application\/json"|type="application\/ld\+json")\b)[^>]*\bsrc=/);
});

test('scripts never block rendering: nothing in the head except small inline snippets', async ({ page }) => {
  await page.goto('/');
  const blocking = await page.evaluate(() => [...document.querySelectorAll('head script[src]')].filter((s) => !s.defer && !s.async).map((s) => s.src));
  expect(blocking).toEqual([]);
  const inlineBytes = await page.evaluate(() => [...document.querySelectorAll('head script:not([src]):not([type])')].reduce((a, s) => a + s.textContent.length, 0));
  expect(inlineBytes).toBeLessThan(3500);
});

test('interaction is responsive: rolling the demo dice and choosing a box respond quickly', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'uses Chromium event timing');
  await load(page, '/#play');
  await page.evaluate(() => { window.__inp = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__inp.push([e.duration, e.name, e.processingStart - e.startTime, e.processingEnd - e.processingStart]); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); });
  await page.locator('[data-roll]').click();
  await page.waitForTimeout(1500);
  await page.locator('button.tile[data-cat="chance"]').click();
  await page.waitForTimeout(300);
  const events = await page.evaluate(() => window.__inp);
  // Handler time is what the page controls; the whole duration also includes waiting for the test machine's other workers.
  const slowest = Math.max(0, ...events.map((e) => e[3]));
  const worst = Math.max(0, ...events.map((e) => e[0]));
  expect(slowest, `slowest handler; events [duration, type, input delay, handler time]: ${JSON.stringify(events)}`).toBeLessThan(100);
  expect(worst, 'worst event duration').toBeLessThan(500);
});
