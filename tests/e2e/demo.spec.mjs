// The playable demo on the home page: a whole game, the rules of keeping and rolling, keyboard play, and resizing.
import { test, expect, seedRandom } from './fixtures.mjs';

test.use({ reducedMotion: 'reduce' }); // dice settle instantly, so whole games run in a second

const roll = (page) => page.locator('[data-roll]');
const tiles = (page) => page.locator('button.tile[data-cat]');
const readDice = (page) => page.evaluate(() => [...document.querySelectorAll('[data-dice] .die')].map((d) => ({
  v: Number(d.getAttribute('data-v')), c: (d.className.match(/die--(red|green|blue)/) || [])[1], kept: d.getAttribute('aria-pressed') === 'true',
})));
const scored = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('button.tile.is-scored')].map((t) => [t.dataset.cat, Number(t.querySelector('[data-score]').textContent)])));
const total = async (page) => Number(await page.locator('[data-total]').first().textContent());

async function playTurn(page, pickCat) {
  await roll(page).click();
  await expect(page.locator('[data-dice] .die:not(.is-out)')).toHaveCount(5, { timeout: 20_000 });
  const cat = pickCat ?? (await page.locator('button.tile.is-option, button.tile.is-zero').first().getAttribute('data-cat'));
  await page.locator(`button.tile[data-cat="${cat}"]`).click(); // select
  await expect(page.locator('[data-score-btn]')).toBeVisible();
  await page.locator('[data-score-btn]').click(); // commit
  return cat;
}

test.beforeEach(async ({ page }) => { await seedRandom(page, 7); await page.goto('/#play'); await expect(page.locator('[data-demo]')).toBeVisible(); });

test('starts at round 1 with 18 empty boxes, a total of 0 and the roll button ready', async ({ page }) => {
  await expect(tiles(page)).toHaveCount(18);
  await expect(page.locator('[data-round]').first()).toHaveText('1');
  expect(await total(page)).toBe(0);
  await expect(roll(page)).toBeEnabled();
  await expect(page.locator('[data-score-btn]')).toBeHidden();
  await expect(page.locator('[data-dice] .die.is-out')).toHaveCount(5);
});

test('rolling shows five dice, and each open box displays exactly the score those dice are worth', async ({ page }) => {
  await roll(page).click();
  const dice = await readDice(page);
  expect(dice).toHaveLength(5);
  for (const d of dice) { expect(d.v).toBeGreaterThanOrEqual(1); expect(d.v).toBeLessThanOrEqual(6); expect(['red', 'green', 'blue']).toContain(d.c); }
  const expected = await page.evaluate(() => {
    const dice = [...document.querySelectorAll('[data-dice] .die')].map((d) => ({ v: Number(d.getAttribute('data-v')), c: (d.className.match(/die--(red|green|blue)/) || [])[1] }));
    return window.RYRules.potentials(dice, {}).scores;
  });
  for (const [cat, pts] of Object.entries(expected)) {
    const shown = await page.locator(`button.tile[data-cat="${cat}"] [data-score]`).textContent();
    expect(Number(shown), cat).toBe(pts);
  }
});

test('three rolls per turn, then the button locks until a box is scored', async ({ page }) => {
  for (let i = 0; i < 3; i++) { await expect(roll(page)).toBeEnabled(); await roll(page).click(); }
  await expect(roll(page)).toBeDisabled();
  await expect(page.locator('.rolls i.is-used')).toHaveCount(3);
  await page.locator('button.tile[data-cat="chance"]').click();
  await page.locator('[data-score-btn]').click();
  await expect(roll(page)).toBeEnabled();
  await expect(page.locator('.rolls i.is-used')).toHaveCount(0);
});

test('a kept die survives the next roll; a released die can change; all kept disables Roll', async ({ page }) => {
  await roll(page).click();
  const before = await readDice(page);
  const dice = page.locator('[data-dice] .die');
  await dice.nth(0).click();
  await dice.nth(3).click();
  await expect(dice.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-kept-count]')).toHaveText('2');
  await roll(page).click();
  const after = await readDice(page);
  expect(after[0]).toMatchObject({ v: before[0].v, c: before[0].c, kept: true });
  expect(after[3]).toMatchObject({ v: before[3].v, c: before[3].c, kept: true });
  await dice.nth(0).click();
  await expect(dice.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-kept-count]')).toHaveText('1');
  for (const i of [0, 1, 2, 4]) { if ((await dice.nth(i).getAttribute('aria-pressed')) !== 'true') await dice.nth(i).click(); }
  await expect(roll(page)).toBeDisabled();
});

test('tapping a box before the first roll explains it instead of scoring it', async ({ page }) => {
  await page.locator('button.tile[data-cat="full_house"]').click();
  await expect(page.locator('[data-msg]')).not.toBeEmpty();
  await expect(page.locator('button.tile.is-scored')).toHaveCount(0);
  await expect(page.locator('[data-score-btn]')).toBeHidden();
});

test('selecting a box shows what it will score; tapping another box moves the selection; the same box twice scores it', async ({ page }) => {
  await roll(page).click();
  await page.locator('button.tile[data-cat="chance"]').click();
  await expect(page.locator('button.tile.is-selected')).toHaveAttribute('data-cat', 'chance');
  await expect(page.locator('[data-score-btn]')).toBeVisible();
  await expect(roll(page)).toBeHidden();
  await page.locator('button.tile[data-cat="ones"]').click();
  await expect(page.locator('button.tile.is-selected')).toHaveAttribute('data-cat', 'ones');
  await page.locator('button.tile[data-cat="ones"]').click();
  await expect(page.locator('button.tile.is-scored')).toHaveCount(1);
  await expect(page.locator('button.tile[data-cat="ones"]')).toBeDisabled();
});

test('a whole 18-turn game: totals add up, boxes fill once each, then Game over and New game resets everything', async ({ page }) => {
  test.setTimeout(180_000);
  const used = [];
  let prev = 0;
  for (let turn = 1; turn <= 18; turn++) {
    await expect(page.locator('[data-round]').first()).toHaveText(String(turn));
    used.push(await playTurn(page));
    const t = await total(page);
    expect(t).toBeGreaterThanOrEqual(prev);
    prev = t;
  }
  expect(new Set(used).size).toBe(18);
  const gameOver = page.locator('[data-gameover]');
  await expect(gameOver).toBeVisible();
  const sc = await scored(page);
  const upper = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'].reduce((a, c) => a + sc[c], 0);
  const sum = Object.values(sc).reduce((a, b) => a + b, 0) + (upper >= 63 ? 35 : 0);
  expect(Object.keys(sc)).toHaveLength(18);
  const finalShown = Number(await page.locator('[data-final]').textContent());
  expect(finalShown).toBe(await total(page));
  // Any extra Yatzy bonus is a multiple of 100 on top of the box sum.
  expect((finalShown - sum) % 100).toBe(0);
  expect(finalShown).toBeGreaterThanOrEqual(sum);
  await expect(page.locator('[data-final-body]')).toContainText(String(finalShown));
  await expect(page.locator('[data-new-game]')).toBeFocused();

  await page.locator('[data-new-game]').click();
  await expect(gameOver).toBeHidden();
  await expect(page.locator('button.tile.is-scored')).toHaveCount(0);
  expect(await total(page)).toBe(0);
  await expect(page.locator('[data-round]').first()).toHaveText('1');
  await expect(roll(page)).toBeFocused();
  await playTurn(page);
  await expect(page.locator('button.tile.is-scored')).toHaveCount(1);
});

test('after three boxes a pointer to the App Store pricing appears once', async ({ page }) => {
  for (let i = 0; i < 3; i++) await playTurn(page);
  await expect(page.locator('[data-msg] a[href="#pricing"]')).toBeVisible();
  await playTurn(page);
  await expect(page.locator('[data-msg] a[href="#pricing"]')).toHaveCount(0);
});

test('whole turns can be played from the keyboard', async ({ page }) => {
  await roll(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-dice] .die:not(.is-out)')).toHaveCount(5);
  const die = page.locator('[data-dice] .die').first();
  await die.focus();
  await page.keyboard.press('Space');
  await expect(die).toHaveAttribute('aria-pressed', 'true');
  const tile = page.locator('button.tile[data-cat="chance"]');
  await tile.focus();
  await page.keyboard.press('Enter');
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('button.tile.is-scored')).toHaveCount(1);
});

test('every control has an accessible name that includes its score when scored', async ({ page }) => {
  await roll(page).click();
  for (const t of await tiles(page).all()) await expect(t).toHaveAccessibleName(/.{3,}/);
  for (const d of await page.locator('[data-dice] .die').all()) expect(await d.getAttribute('aria-label')).toMatch(/\d/);
  await page.locator('button.tile[data-cat="chance"]').click();
  await page.locator('[data-score-btn]').click();
  await expect(page.locator('button.tile[data-cat="chance"]')).toHaveAccessibleName(/\d/);
});

test('a second Yatzy after scoring 50 is the joker and adds the 100-point bonus', async ({ page }) => {
  // Every random draw is 4: each die is a 5 (1 + 4 % 6) and green (4 % 3 = 1), so every roll is a Yatzy.
  await page.addInitScript(() => { window.crypto.getRandomValues = (a) => { a[0] = 4; return a; }; });
  await page.reload();
  await playTurn(page, 'yatzy');
  expect(await scored(page)).toMatchObject({ yatzy: 50 });
  await roll(page).click();
  await page.locator('button.tile[data-cat="fives"]').click();
  await expect(page.locator('[data-score-pts]')).toHaveText('25');
  await page.locator('[data-score-btn]').click();
  expect(await total(page)).toBe(50 + 25 + 100);
  await expect(page.locator('[data-msg]')).not.toBeEmpty();
});

test('resizing the window mid-game keeps every die inside the table', async ({ page }) => {
  await roll(page).click();
  await page.locator('[data-dice] .die').first().click();
  const outside = () => page.evaluate(() => {
    const tray = document.querySelector('.tray').getBoundingClientRect();
    return [...document.querySelectorAll('[data-dice] .die:not(.is-out)')].filter((d) => { const r = d.getBoundingClientRect(); return r.left < tray.left - 2 || r.right > tray.right + 2 || r.top < tray.top - 2 || r.bottom > tray.bottom + 2; }).length;
  });
  for (const [w, h] of [[390, 844], [1280, 800], [768, 1024], [360, 640]]) {
    await page.setViewportSize({ width: w, height: h });
    await expect.poll(outside, { message: `${w}x${h}`, timeout: 10_000 }).toBe(0);
  }
});

test.describe('with animation on', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('the dice tumble and settle, and the roll button waits for them', async ({ page }) => {
    const disabledRightAfterClick = await page.evaluate(() => {
      const b = document.querySelector('[data-roll]');
      b.click();
      return b.disabled;
    });
    expect(disabledRightAfterClick).toBe(true);
    await expect(roll(page)).toBeEnabled({ timeout: 8000 });
    await expect(page.locator('[data-dice] .die:not(.is-out)')).toHaveCount(5);
    await page.locator('button.tile[data-cat="chance"]').click();
    await page.locator('[data-score-btn]').click();
    await expect(page.locator('button.tile.is-scored')).toHaveCount(1);
  });
});
