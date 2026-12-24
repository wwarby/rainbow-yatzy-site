// Every kind of page loads cleanly, shows its essentials and works on the basics, in every browser and device project.
import { test, expect } from './fixtures.mjs';

test.describe('home page', () => {
  test('loads with no errors and shows the essentials', async ({ page }) => {
    const res = await page.goto('/');
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(/Rainbow Yatzy/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.hero a[data-store-link]')).toBeVisible();
    await expect(page.locator('.phone__screen img')).toBeVisible();
    await page.waitForLoadState('load');
    expect(await page.evaluate(() => document.fonts.status)).toBe('loaded');
  });

  test('the hero screenshot actually loaded, and so did every image on the page', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const broken = await page.evaluate(async () => {
      const imgs = [...document.images];
      await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
      return imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
    });
    expect(broken).toEqual([]);
  });

  test('the App Store button links to the app with campaign attribution', async ({ page }) => {
    await page.goto('/');
    const hrefs = await page.locator('a[data-store-link]').evaluateAll((as) => as.map((a) => a.href));
    expect(hrefs).toHaveLength(2);
    for (const h of hrefs) {
      const u = new URL(h);
      expect(u.origin + u.pathname).toBe('https://apps.apple.com/app/id6843219615');
      expect(u.searchParams.get('ct')).toMatch(/^site-(hero|closing)$/);
      expect(u.searchParams.has('pt')).toBe(false);
    }
  });

  test('every section becomes visible when scrolled to (nothing is stuck invisible)', async ({ page }) => {
    await page.goto('/');
    // Scroll a screenful at a time. Whatever is on screen must be revealed (fully visible) within a moment.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const view = page.viewportSize().height;
    const hiddenOnScreen = () => page.evaluate(() => [...document.querySelectorAll('.reveal:not(.is-in)')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight * 0.85; }).map((e) => e.className));
    for (let y = 0; y < height; y += Math.round(view * 0.5)) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      await expect.poll(hiddenOnScreen, { timeout: 5000 }).toEqual([]);
    }
    for (const id of ['play', 'rainbow', 'features', 'pricing', 'faq']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  });

  test('FAQ items open and close and show their answers', async ({ page }) => {
    await page.goto('/#faq');
    const first = page.locator('details.qa').first();
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');
    await expect(first.locator('p')).toBeVisible();
    await first.locator('summary').click();
    await expect(first).not.toHaveAttribute('open', '');
  });

  test('in-page navigation jumps to the section and the target is not hidden under the sticky header', async ({ page }, testInfo) => {
    await page.goto('/');
    const link = page.locator('.nav__links a[href="#pricing"]');
    if (!(await link.isVisible())) { test.skip(true, 'section links are hidden on narrow screens'); }
    await link.click();
    await expect(page).toHaveURL(/#pricing$/);
    await expect.poll(async () => page.evaluate(() => Math.round(document.querySelector('#pricing').getBoundingClientRect().top))).toBeLessThan(200);
    const headerBottom = await page.evaluate(() => document.querySelector('.nav').getBoundingClientRect().bottom);
    const titleTop = await page.evaluate(() => document.querySelector('#pricing .section__title').getBoundingClientRect().top);
    expect(titleTop).toBeGreaterThanOrEqual(headerBottom - 1);
    void testInfo;
  });

  test('the pricing card shows a price', async ({ page }) => {
    await page.goto('/#pricing');
    await expect(page.locator('.js-price')).toHaveText(/[\d]/);
  });
});

for (const [path, title] of [['/privacy/', /Privacy/], ['/support/', /Support/]]) {
  test(`${path} loads, has one h1, its sections and a way back home`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.locator('h2').count()).toBeGreaterThanOrEqual(3);
    await page.locator('.brand').click();
    await expect(page).toHaveURL(/\/$/);
  });
}

test('the support page offers a working mailto link', async ({ page }) => {
  await page.goto('/support/');
  const href = await page.locator('a.btn[href^="mailto:"]').getAttribute('href');
  expect(href).toMatch(/^mailto:rainbow-yatzy@wwarby\.com\?subject=Rainbow%20Yatzy|^mailto:rainbow-yatzy@wwarby\.com\?subject=Rainbow Yatzy/);
});

test('an unknown address shows the friendly 404 page with a status of 404, and its button goes home', async ({ page }) => {
  page.__expect404 = true;
  const res = await page.goto('/no/such/page.html');
  expect(res.status()).toBe(404);
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.notfound')).toBeVisible();
  await page.locator('.notfound a.btn').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.hero')).toBeVisible();
});

test('the footer language menu is present and shows the page language', async ({ page }) => {
  await page.goto('/de/');
  await expect(page.locator('footer select[data-lang-menu]')).toHaveValue('/de/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('trailing-slash-less addresses redirect to the canonical page', async ({ page, baseURL }) => {
  const res = await page.goto('/privacy');
  expect(res.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/privacy/');
  void baseURL;
});
