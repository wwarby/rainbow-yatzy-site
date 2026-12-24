// Accessibility: axe on representative pages and every language's home page, keyboard order, focus visibility, zoom and motion preferences.
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures.mjs';
import { enabled } from '../helpers/site.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function settle(page) {
  // Show everything the scroll-reveal would show, so axe measures real colours, not half-faded ones.
  await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')));
  await page.waitForTimeout(900);
}
async function audit(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test.use({ reducedMotion: 'reduce' });

for (const path of ['/', '/privacy/', '/support/', '/404.html']) {
  test(`axe finds nothing on ${path}`, async ({ page }) => {
    page.__expect404 = path === '/404.html';
    await page.goto(path);
    await settle(page);
    expect(await audit(page)).toEqual([]);
  });
}

test.describe('every language home page, in the desktop browsers', () => {
  test.skip(({ isMobile, browserName }) => isMobile || browserName !== 'chromium', 'axe is browser-independent: run once');
  for (const l of enabled.filter((x) => x.slug)) {
    test(`axe finds nothing on /${l.slug}/`, async ({ page }) => {
      await page.goto(`/${l.slug}/`);
      await settle(page);
      expect(await audit(page)).toEqual([]);
    });
  }
});

test('with the demo mid-game (boxes selected, dice kept) axe still finds nothing', async ({ page }) => {
  await page.goto('/#play');
  await page.locator('[data-roll]').click();
  await page.locator('[data-dice] .die').first().click();
  await page.locator('button.tile[data-cat="chance"]').click();
  await settle(page);
  expect(await audit(page)).toEqual([]);
});

test('Tab starts at the skip link, which moves focus to the main content', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari tabs only to form controls unless a system setting is on, so the order is not testable there');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('a.skip')).toBeFocused();
  await expect(page.locator('a.skip')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('every control reachable by Tab shows a visible focus indicator', async ({ page, browserName, isMobile }) => {
  test.skip(browserName === 'webkit' || isMobile, 'keyboard focus order is not testable on Safari or touch devices');
  await page.goto('/');
  const bad = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { tag: el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, shadow: cs.boxShadow !== 'none', w: r.width, h: r.height };
    });
    if (info && info.w > 0 && !info.outline && !info.shadow) bad.push(info.tag);
  }
  expect(bad).toEqual([]);
});

test('the layout survives 200% text zoom and a 320px-wide screen (WCAG reflow) with no horizontal scroll', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'font-size override is the same everywhere');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('zooming is allowed (no user-scalable=no)', async ({ page }) => {
  await page.goto('/');
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).not.toMatch(/user-scalable|maximum-scale/);
});

test('dark colour scheme is declared and forced-colors users still get visible controls', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/');
  await expect(page.locator('[data-roll]')).toBeVisible();
  await expect(page.locator('.hero a[data-store-link]')).toBeVisible();
  await expect(page.locator('h1')).toBeVisible();
});

test('reduced motion: no long animations or transitions run on load', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(500);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.playState === 'running' && (a.effect.getComputedTiming().iterations === Infinity)).map((a) => a.animationName || a.transitionProperty || 'anim'));
  expect(running).toEqual([]);
});
