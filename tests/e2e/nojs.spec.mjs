// Without JavaScript the page is still a complete, readable document, and with a broken WebGL the dice still show.
import { test, expect } from './fixtures.mjs';

test.describe('JavaScript off', () => {
  test.use({ javaScriptEnabled: false });
  test('the content, headings, FAQ and store button are all present and visible', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.hero a[data-store-link]')).toBeVisible();
    for (const id of ['rainbow-title', 'features-title', 'pricing-title', 'faq-title']) {
      const opacity = await page.locator(`#${id}`).evaluate((e) => getComputedStyle(e).opacity + ' ' + getComputedStyle(e.closest('.reveal') || e).opacity);
      expect(opacity, id).toBe('1 1');
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    await page.locator('details.qa').first().locator('summary').click();
    await expect(page.locator('details.qa').first().locator('p')).toBeVisible();
    await expect(page.locator('.js-price')).toHaveText('$4.99');
  });
  test('the privacy and support pages read fine', async ({ page }) => {
    for (const p of ['/privacy/', '/support/', '/de/']) { await page.goto(p); await expect(page.locator('h1')).toBeVisible(); }
  });
});

test.describe('WebGL unavailable', () => {
  test('the hero dice fall back to flat dice that are visible', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/i.test(type) ? null : orig.call(this, type, ...a); };
    });
    await page.goto('/');
    await page.waitForTimeout(600);
    await expect(page.locator('.cube-wrap.has-3d')).toHaveCount(0);
    for (const die of await page.locator('.cube-wrap .die--fallback').all()) {
      const box = await die.boundingBox();
      expect(box.width).toBeGreaterThan(20);
    }
  });
  test('a WebGL context that throws on shader compile does not break the page', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const gl = orig.call(this, type, ...a);
        if (gl && /webgl/i.test(type)) gl.compileShader = () => { throw new Error('simulated shader failure'); };
        return gl;
      };
    });
    await page.goto('/');
    await page.waitForTimeout(600);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('[data-roll]')).toBeVisible();
    await expect(page.locator('.cube-wrap .die--fallback').first()).toBeVisible();
  });
  test('forced on, the 3D dice start after load, fill their boxes and keep turning without errors', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'headless Firefox and Safari have no WebGL');
    await page.addInitScript(() => { window.RY_FORCE_WEBGL = true; });
    await page.goto('/');
    await expect(page.locator('.cube-wrap.has-3d')).toHaveCount(3, { timeout: 8000 });
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('canvas.die3d')].every((c) => c.width > 40 && c.width === c.height)), { timeout: 8000 }).toBe(true);
    await expect(page.locator('.cube-wrap.has-3d .die--fallback').first()).toBeHidden();
    await page.waitForTimeout(600);
  });
  test('with WebGL, each hero die is either a live canvas or a visible fallback, never blank', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => [...document.querySelectorAll('.cube-wrap')].map((w) => ({ canvas: !!w.querySelector('canvas.die3d'), fallbackVisible: !!w.querySelector('.die--fallback') && getComputedStyle(w.querySelector('.die--fallback')).display !== 'none' && getComputedStyle(w.querySelector('.die--fallback')).visibility !== 'hidden' && getComputedStyle(w.querySelector('.die--fallback')).opacity !== '0' })));
    expect(state).toHaveLength(3);
    for (const s of state) expect(s.canvas || s.fallbackVisible).toBe(true);
  });
});
