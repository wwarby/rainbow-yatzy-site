// Language handling: automatic redirect by browser language, the saved choice, the menu, crawlers, and local prices.
import fs from 'node:fs';
import { test, expect } from './fixtures.mjs';
import { enabled } from '../helpers/site.mjs';

test.skip(({ isMobile }) => isMobile, 'language logic does not depend on the device; desktop browsers cover it');

const prices = JSON.parse(fs.readFileSync(new URL('../../_data/prices.json', import.meta.url), 'utf8'));

// browser language -> where an English page sends a first-time visitor
const REDIRECTS = {
  'en-US': '/', 'en-GB': '/', 'en': '/', 'sw-KE': '/' /* unsupported: stays English */,
  'de-DE': '/de/', 'de-AT': '/de/', 'fr-FR': '/fr/', 'fr-CA': '/fr-ca/', 'es-ES': '/es/', 'es-MX': '/es-419/', 'es-AR': '/es-419/',
  'pt-BR': '/pt-br/', 'pt-PT': '/pt-pt/', 'zh-CN': '/zh-hans/', 'zh-SG': '/zh-hans/', 'zh-TW': '/zh-hant/', 'zh-HK': '/zh-hk/', 'zh-Hant': '/zh-hant/',
  'nb-NO': '/no/', 'nn-NO': '/no/', 'ja-JP': '/ja/', 'ko-KR': '/ko/', 'ar-EG': '/ar/', 'he-IL': '/he/', 'it-IT': '/it/', 'nl-NL': '/nl/',
  'ru-RU': '/ru/', 'tr-TR': '/tr/', 'pl-PL': '/pl/', 'sv-SE': '/sv/', 'id-ID': '/id/', 'hi-IN': '/hi/', 'uk-UA': '/uk/', 'vi-VN': '/vi/',
};

test.describe('automatic language by browser setting', () => {
  for (const [locale, target] of Object.entries(REDIRECTS)) {
    test(`${locale} -> ${target}`, async ({ browser, baseURL }) => {
      const ctx = await browser.newContext({ locale, baseURL });
      const page = await ctx.newPage();
      await page.goto('/');
      await expect.poll(() => new URL(page.url()).pathname).toBe(target);
      await ctx.close();
    });
  }

  test('privacy, support and the #hash survive the redirect', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'de-DE', baseURL });
    const page = await ctx.newPage();
    await page.goto('/privacy/');
    await expect.poll(() => new URL(page.url()).pathname).toBe('/de/privacy/');
    await page.goto('/support/');
    await expect.poll(() => new URL(page.url()).pathname).toBe('/de/support/');
    await page.goto('/#faq');
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/de/#faq');
    await ctx.close();
  });

  test('a language page itself never redirects, whatever the browser prefers', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'fr-FR', baseURL });
    const page = await ctx.newPage();
    await page.goto('/de/');
    await page.waitForTimeout(400);
    expect(new URL(page.url()).pathname).toBe('/de/');
    await ctx.close();
  });

  test('the first matching language in the browser list wins; English first means stay', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'en-GB', baseURL, extraHTTPHeaders: {} });
    const page = await ctx.newPage();
    await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['en-GB', 'de-DE'] }));
    await page.goto('/');
    await page.waitForTimeout(400);
    expect(new URL(page.url()).pathname).toBe('/');
    const page2 = await ctx.newPage();
    await page2.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['xx-XX', 'it-IT', 'en'] }));
    await page2.goto('/');
    await expect.poll(() => new URL(page2.url()).pathname).toBe('/it/');
    await ctx.close();
  });

  test('crawlers are left on the page they asked for, so each language is indexed at its own URL', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'de-DE', baseURL, userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
    const page = await ctx.newPage();
    await page.goto('/');
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe('/');
    await ctx.close();
  });
});

test.describe('the language menu', () => {
  test('choosing a language opens that page, remembers it, and then wins over the browser language', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'en-GB', baseURL });
    const page = await ctx.newPage();
    await page.route(/i\.wwarby\.com/, (r) => r.fulfill({ status: 204, body: '' }));
    await page.goto('/support/');
    await page.locator('footer select[data-lang-menu]').selectOption({ label: '日本語' });
    await expect.poll(() => new URL(page.url()).pathname).toBe('/ja/support/');
    expect(await page.evaluate(() => localStorage.getItem('lang'))).toBe('ja');
    await page.goto('/');
    await expect.poll(() => new URL(page.url()).pathname).toBe('/ja/');
    // And choosing English again sticks, too.
    await page.locator('footer select[data-lang-menu]').selectOption({ label: 'English' });
    await expect.poll(() => new URL(page.url()).pathname).toBe('/');
    await ctx.close();
  });

  test('a German visitor who chose English is not sent back to German', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'de-DE', baseURL });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('lang', 'en'));
    await page.goto('/');
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe('/');
    await ctx.close();
  });

  test('a corrupt saved language is ignored', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ locale: 'en-GB', baseURL });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('lang', 'klingon'));
    await page.goto('/');
    await page.waitForTimeout(400);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.locator('h1')).toBeVisible();
    await ctx.close();
  });

  test('both menus (header and footer) list every language, in its own name', async ({ page }) => {
    await page.goto('/');
    for (const sel of await page.locator('select[data-lang-menu]').all()) {
      const opts = await sel.locator('option').allTextContents();
      expect(opts).toHaveLength(enabled.length);
      expect(opts).toContain('Deutsch');
      expect(opts).toContain('日本語');
      expect(opts).toContain('العربية');
    }
  });
});

test.describe('right-to-left languages', () => {
  for (const slug of ['ar', 'fa', 'he', 'ur']) {
    test(`/${slug}/ is laid out right to left`, async ({ page }) => {
      await page.goto(`/${slug}/`);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const [navLeft, brandLeft] = await page.evaluate(() => [document.querySelector('.lang--nav').getBoundingClientRect().left, document.querySelector('.brand').getBoundingClientRect().left]);
      expect(brandLeft).toBeGreaterThan(navLeft); // brand sits on the right, language menu on the left
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('the local price', () => {
  const show = async (browser, baseURL, opts, path = '/ja-none/') => {
    const ctx = await browser.newContext({ baseURL, ...opts });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('lang', 'en')); // stay on the English page whatever the locale
    await page.goto('/#pricing');
    const text = (await page.locator('.js-price').textContent()).trim();
    await ctx.close();
    void path;
    return text;
  };
  const digits = (n) => String(n).replace('.', '[.,]');

  test('United Kingdom shows pounds', async ({ browser, baseURL }) => {
    const t = await show(browser, baseURL, { locale: 'en-GB' });
    expect(t).toMatch(/£/);
    expect(t).toMatch(new RegExp(digits(prices.prices.GB.amount)));
  });
  test('United States and unknown regions show the US price', async ({ browser, baseURL }) => {
    expect(await show(browser, baseURL, { locale: 'en-US' })).toBe('$4.99');
    expect(await show(browser, baseURL, { locale: 'en-ZZ' })).toBe('$4.99');
    expect(await show(browser, baseURL, { locale: 'en' , timezoneId: 'Atlantic/Azores' })).toBe('$4.99');
  });
  test('Germany shows euros', async ({ browser, baseURL }) => {
    expect(await show(browser, baseURL, { locale: 'de-DE' })).toMatch(/€/);
  });
  test('Japan shows yen without decimals', async ({ browser, baseURL }) => {
    const t = await show(browser, baseURL, { locale: 'ja-JP' });
    expect(t).toMatch(/[¥￥]/);
    expect(t).not.toMatch(/[.]\d\d/);
  });
  test('with no region in the language the time zone decides', async ({ browser, baseURL }) => {
    expect(await show(browser, baseURL, { locale: 'en', timezoneId: 'Europe/London' })).toMatch(/£/);
    expect(await show(browser, baseURL, { locale: 'en', timezoneId: 'Australia/Sydney' })).toMatch(/A?\$|AU/);
  });
  test('every territory in the price table renders without error', async ({ page }) => {
    await page.goto('/');
    const failures = await page.evaluate((table) => {
      const bad = [];
      for (const [country, p] of Object.entries(table.prices)) {
        try { if (!new Intl.NumberFormat('en', { style: 'currency', currency: p.currency }).format(p.amount)) bad.push(country); } catch (e) { bad.push(country + ' ' + e.message); }
      }
      return bad;
    }, prices);
    expect(failures).toEqual([]);
  });
  test('the price table embedded in the page is the one in _data', async ({ page }) => {
    await page.goto('/');
    const embedded = await page.evaluate(() => JSON.parse(document.getElementById('store-prices').textContent));
    expect(embedded).toEqual(prices);
  });
});
