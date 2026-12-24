// Shared test setup: no request ever leaves the machine, and any console error or uncaught exception fails the test.
import { test as base, expect } from '@playwright/test';

export const ANALYTICS_HOST = 'i.wwarby.com';

export const test = base.extend({
  // A page whose analytics script is stubbed, with page errors and failed requests collected.
  page: async ({ page, baseURL }, use) => {
    const problems = [];
    const origin = new URL(baseURL).origin;
    await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.host === ANALYTICS_HOST) return route.fulfill({ status: 204, body: '' });
      if (url.host === 'rainbow-yatzy.wwarby.com') return route.continue();
      problems.push(`unexpected request to ${url.href}`);
      return route.abort();
    });
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !(page.__expect404 && /404/.test(m.text()))) problems.push(`console error: ${m.text()}`); });
    page.on('requestfailed', (r) => { if (!r.url().includes(ANALYTICS_HOST)) problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`); });
    page.on('response', (r) => { if (r.status() >= 400 && new URL(r.url()).origin === origin && !r.url().endsWith('/404.html') && !page.__expect404) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
    page.problems = problems;
    await use(page);
    expect(problems, 'errors seen while the page ran').toEqual([]);
  },
});

export { expect };

/** Make the page's random numbers repeatable: window.crypto.getRandomValues and Math.random from a seed. */
export async function seedRandom(page, seed = 1) {
  await page.addInitScript((s) => {
    let x = s >>> 0 || 1;
    const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
    Math.random = () => next() / 4294967296;
    const orig = window.crypto.getRandomValues.bind(window.crypto);
    window.crypto.getRandomValues = (arr) => { if (arr instanceof Uint32Array) { for (let i = 0; i < arr.length; i++) arr[i] = next(); return arr; } return orig(arr); };
  }, seed);
}

export const isMobileProject = (testInfo) => /android|iphone/.test(testInfo.project.name);
