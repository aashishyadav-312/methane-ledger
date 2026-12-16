/// <reference lib="dom" />
/*
 * Step 6: the v2 home flow. Select a mine (search, map, route), the panel, Run, the scroll docking, Esc, phone, and
 * reduced motion. Runs against the built app (`npm run build`, then the Playwright web server).
 *
 * Screenshots for the PR: V2_HOME_SHOTS=1 npx playwright test e2e/v2/home.spec.ts -g screenshots
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

interface Golden {
  closure_curve: { moonidih_record: { curve: { power: Record<string, number> } } };
  cases: Record<
    string,
    { name: string; type: string; modelStatus: string; breakeven: number | null; closureYear: number }
  >;
}
const golden = JSON.parse(readFileSync(resolve(ROOT, 'tests/golden/estimation_v2.json'), 'utf8')) as Golden;
const timeline = JSON.parse(readFileSync(resolve(ROOT, 'src/generated/closure_timeline.json'), 'utf8')) as Record<
  string,
  { runoutYear?: number | null }
>;

const MOONIDIH = 'bccl-moonidih';
const AMP = 'bccl-amp-colliery';
/** The cheapest project's break-evens (tests/golden/design_v3.json): Moonidih at its own closure year, and AMP Colliery. */
const design = JSON.parse(readFileSync(resolve(ROOT, 'tests/golden/design_v3.json'), 'utf8')) as {
  cases: Record<string, { breakeven: number }>;
};
const MOONIDIH_BE = design.cases[`moonidih_record_${timeline[MOONIDIH].runoutYear}`].breakeven;
const AMP_BE = design.cases[AMP].breakeven;
/** An opencast mine the estimate cannot abate, from the goldens. */
const OPENCAST = Object.values(golden.cases).find((c) => c.type === 'OC' && c.modelStatus === 'not_abatable')!;

/** A break-even as shown: below zero it reads $0.00 (pays without credits). */
const money = (x: number) => `$${Math.max(0, x).toFixed(2)}`;

async function search(page: Page, text: string) {
  const box = page.getByRole('combobox', { name: 'Search mines' });
  await box.fill(text);
  await expect(page.getByRole('listbox', { name: 'Matching mines' })).toBeVisible();
  await box.press('Enter');
}

const panel = (page: Page) => page.getByTestId('v2-panel');
const mapG = (page: Page) => page.locator('.mmv2-base g').first();

async function scrollToResults(page: Page) {
  const top = await page.getByTestId('v2-results').evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((y) => window.scrollTo(0, y), top);
}

test.describe('v2 home', () => {
  test('type "moo", Enter: the panel opens, the link names the mine, Run gives the record break-even', async ({
    page,
  }) => {
    await page.goto('./#/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      "Can carbon credits pay to capture a coal mine's methane?",
    );
    await search(page, 'moo');
    await expect(panel(page).getByRole('heading', { level: 1, name: 'Moonidih' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/mine/${MOONIDIH}`));
    await expect(panel(page).getByText('Illustrative inputs')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('v2-breakeven')).toHaveText(new RegExp(`^\\${money(MOONIDIH_BE)}`));
    await expect(page.getByTestId('v2-cue')).toBeVisible();
    // The results section is Step 7's dashboard, with the same break-even as the panel (it counts up once seen).
    await expect(page.getByTestId('results-v2')).toBeAttached();
    await scrollToResults(page);
    await expect(page.getByTestId('results-breakeven')).toHaveText(money(MOONIDIH_BE));
    await page.evaluate(() => window.scrollTo(0, 0));
    // The link keeps every input, plus the mine.
    await expect(page).toHaveURL(/[?&]p=\d/);
    await expect(page).toHaveURL(new RegExp(`[?&]m=${MOONIDIH}`));
  });

  test('AMP Colliery shows the estimate break-even', async ({ page }) => {
    await page.goto('./#/');
    await search(page, golden.cases[AMP].name);
    await expect(panel(page).getByRole('heading', { level: 1, name: golden.cases[AMP].name })).toBeVisible();
    await expect(panel(page).getByText('Estimated inputs')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('v2-breakeven')).toHaveText(new RegExp(`^\\${money(AMP_BE)}`));
  });

  test('an opencast mine shows "not abatable" and the input that would change it', async ({ page }) => {
    await page.goto('./#/');
    await search(page, OPENCAST.name);
    await expect(panel(page).getByRole('heading', { level: 1, name: OPENCAST.name })).toBeVisible();
    await expect(page.getByTestId('v2-not-modelled')).toHaveText(/not abatable/i);
    await expect(panel(page).getByRole('group', { name: 'Gassiness grade' })).toHaveCount(0);
    await expect(panel(page).getByTestId('v2-opencast')).toContainText(
      'Opencast mines have no drained gas or ventilation air to capture.',
    );
    await expect(panel(page).getByLabel('Measured methane')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Run the model' })).toHaveCount(0);
  });

  test('a grade in the link does not give an opencast mine gas: the notice, not a result', async ({ page }) => {
    await page.goto('./#/mine/ecl-rajmahal-ocp?deg=3');
    await expect(panel(page).getByTestId('v2-opencast')).toContainText(
      'Opencast mines have no drained gas or ventilation air to capture.',
    );
    await expect(page.getByTestId('v2-not-modelled')).toBeVisible();
    await expect(panel(page).getByRole('group', { name: 'Gassiness grade' })).toHaveCount(0);
    await expect(page.getByTestId('v2-breakeven')).toHaveCount(0);
    await panel(page).getByLabel('Measured methane').fill('4');
    await expect(panel(page).getByRole('button', { name: 'Run the model' })).toBeVisible();
  });

  test('the project economics group sets the discount rate, and the results show it', async ({ page }) => {
    await page.goto('./#/');
    await search(page, 'moo');
    const econ = panel(page).getByTestId('v2-economics');
    await expect(
      econ.getByRole('group', { name: 'Discount rate' }).getByRole('button', { name: '10%' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await econ.getByRole('group', { name: 'Discount rate' }).getByRole('button', { name: '12%' }).click();
    await panel(page).getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('econ-discount')).toContainText('12%');
    await expect(econ.getByTestId('v2-gwp-line')).toContainText('GWP 28 (100-year, AR5)');
  });

  test('the results have a summary bar with a mini map of the mine; the map does not dock', async ({ page }) => {
    await page.goto(`./#/mine/${MOONIDIH}`);
    await expect(page.getByTestId('v2-breakeven')).toBeVisible();
    await expect(page.getByTestId('v2-results')).toBeVisible();
    await scrollToResults(page);
    await expect(page.locator('.mmv2[data-docked="true"]')).toHaveCount(0);
    const mini = page.getByTestId('results-minimap');
    await expect(mini).toBeVisible();
    await expect(mini).toContainText('Jharkhand');
    const bar = (await page.getByTestId('results-summary').boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(96);
    expect((await mini.locator('svg').boundingBox())!.width).toBe(72);
    // The whole card is a link back to the map: it scrolls to the top.
    await mini.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('Esc closes the panel and goes back to all of India', async ({ page }) => {
    await page.goto('./#/');
    const fit = await mapG(page).getAttribute('transform');
    await search(page, 'moo');
    await expect(panel(page)).toBeVisible();
    await expect.poll(() => mapG(page).getAttribute('transform')).not.toBe(fit);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      "Can carbon credits pay to capture a coal mine's methane?",
    );
    await expect.poll(() => mapG(page).getAttribute('transform')).toBe(fit);
  });

  test('a click on a mine dot selects it', async ({ page }) => {
    await page.goto('./#/');
    const dot = page.locator(`.mmv2-dots [data-id="${MOONIDIH}"]`).first();
    const b = (await dot.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page).toHaveURL(new RegExp(`#/mine/`));
    await expect(panel(page)).toBeVisible();
  });

  test('with reduced motion: no fly-to', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#/');
    // The map jumps: sampled every frame, it shows only the fitted view and then the mine's view, nothing between.
    await page.evaluate(() => {
      const seen = new Set<string>();
      (window as unknown as { __seen: Set<string> }).__seen = seen;
      const g = document.querySelector('.mmv2-base g')!;
      const tick = () => {
        seen.add(g.getAttribute('transform') ?? '');
        requestAnimationFrame(tick);
      };
      tick();
    });
    await search(page, 'moo');
    await expect(panel(page)).toBeVisible();
    await page.waitForTimeout(1000);
    const seen = await page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);
    expect(seen).toHaveLength(2);
    await panel(page).getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('v2-results')).toBeVisible();
  });

  test('phone: search on top, a bottom sheet with three snap points, results below', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('./#/');
    await search(page, 'moo');
    const sheet = page.locator('.v2-sheet');
    await expect(sheet).toHaveAttribute('data-snap', 'peek');
    await expect(sheet.getByRole('heading', { level: 1, name: 'Moonidih' })).toBeVisible();
    const peekTop = async () => (await sheet.boundingBox())!.y;
    await expect.poll(peekTop).toBe(844 - 240);
    await sheet.getByRole('button', { name: 'Show more of the panel' }).click();
    await expect(sheet).toHaveAttribute('data-snap', 'half');
    await expect.poll(peekTop).toBe(844 - 422);

    // A flick up on the grabber (the sheet's top 28px) goes on to full, however fast the machine runs it.
    const head = sheet.locator('.v2-sheet-grabber');
    const hb = (await head.boundingBox())!;
    await page.mouse.move(hb.x + 40, hb.y + 22);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) {
      await page.mouse.move(hb.x + 40, hb.y + 22 - i * 40);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await expect(sheet).toHaveAttribute('data-snap', 'full');

    await sheet.getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('v2-breakeven')).toHaveText(new RegExp(`^\\${money(MOONIDIH_BE)}`));
    await expect(page.getByTestId('v2-results')).toBeVisible();
    await scrollToResults(page);
    // PLAN_V2_1 B3: a summary bar of at most 15% of the viewport, with a 44px mini map that links to the top.
    const bar = (await page.getByTestId('results-summary').boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(0.15 * 844);
    const mini = page.getByTestId('results-minimap');
    await expect(mini).toBeVisible();
    expect((await mini.locator('svg').boundingBox())!.width).toBe(44);
    await mini.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await ctx.close();
  });
});

test.describe('home map input (PLAN_V2_1 C1)', () => {
  test('the map does not move on load, and a drag at the fitted view does nothing', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // No fade or scale on the map's wrapper, from the first frame.
    expect(await page.locator('.v2-home-map').evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(await page.locator('.v2-home-map').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    const fit = await mapG(page).getAttribute('transform');
    await page.mouse.move(900, 500);
    await page.mouse.down();
    await page.mouse.move(700, 400, { steps: 6 });
    await page.mouse.up();
    expect(await mapG(page).getAttribute('transform')).toBe(fit);
  });

  test('the wheel scrolls the page; Ctrl and the wheel zooms the map', async ({ page }) => {
    await page.goto(`./#/mine/${MOONIDIH}`);
    await expect(page.getByTestId('v2-breakeven')).toBeVisible();
    await expect.poll(async () => (await mapG(page).getAttribute('transform')) ?? '').toContain('scale(');
    await page.waitForTimeout(500);
    const before = await mapG(page).getAttribute('transform');
    await page.mouse.move(400, 500);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await mapG(page).getAttribute('transform')).toBe(before);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect.poll(() => mapG(page).getAttribute('transform')).not.toBe(before);
  });
});

test.describe('phone home (owner feedback)', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test('the map of India starts below the "Show mines where" links, not under them', async ({ page }) => {
    await page.goto('./#/');
    const links = page.getByTestId('v2-home-find');
    await expect(links).toBeVisible();
    await page.waitForTimeout(1500); // the load animation is over
    const linksBottom = (await links.boundingBox())!.y + (await links.boundingBox())!.height;
    const mapTop = (await page.locator('.mmv2-base g').first().boundingBox())!.y;
    expect(mapTop).toBeGreaterThanOrEqual(linksBottom);
  });
});

test.describe('phone sheets (owner feedback)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the state list shows several rows, its head is opaque, and scrolling opens the sheet fully', async ({
    page,
  }) => {
    await page.goto('./#/state/maharashtra');
    const sheet = page.locator('.v2-sheet');
    await expect(sheet.getByRole('heading', { level: 1, name: 'Maharashtra' })).toBeVisible();
    await expect(sheet).toHaveAttribute('data-snap', 'half');
    await expect(sheet.getByText('scroll for all')).toBeVisible();
    // At half height at least three rows are fully in view, under a head that does not wrap into the rows.
    const scroller = page.getByTestId('v2-area-scroll');
    const sb = (await scroller.boundingBox())!;
    const inView = await sheet
      .locator('tbody tr')
      .evaluateAll(
        (rows, box) =>
          rows.filter((r) => r.getBoundingClientRect().top >= box.top && r.getBoundingClientRect().bottom <= box.bottom)
            .length,
        { top: sb.y, bottom: sb.y + sb.height },
      );
    expect(inView).toBeGreaterThanOrEqual(3);
    // The head cells are one height, and the element at the head's centre is the head, never a row.
    const heights = await sheet
      .locator('thead th')
      .evaluateAll((ths) => ths.map((t) => Math.round(t.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    // Scroll the list: the sheet goes to full, and the head stays on top of the rows.
    await scroller.evaluate((el) => (el.scrollTop = 120));
    await expect(sheet).toHaveAttribute('data-snap', 'full');
    await scroller.evaluate((el) => (el.scrollTop = 200));
    const headBox = (await sheet.locator('thead th').first().boundingBox())!;
    const top = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('th, td')?.tagName ?? null, {
      x: headBox.x + headBox.width / 2,
      y: headBox.y + headBox.height / 2,
    });
    expect(top).toBe('TH');
  });

  test('a mine the model cannot run says why in the peek, with one button for what to enter', async ({ page }) => {
    await page.goto('./#/mine/ecl-rajmahal-ocp');
    const sheet = page.locator('.v2-sheet');
    await expect(sheet.getByText('Swipe up for the inputs')).toBeVisible();
    const peek = page.getByTestId('v2-notmodelled-peek');
    await expect(peek).toContainText('Not abatable.');
    const action = page.getByTestId('v2-fix-action');
    await expect(action).toHaveText('Enter measured methane');
    const ab = (await action.boundingBox())!;
    expect(ab.y + ab.height).toBeLessThanOrEqual(844); // inside the screen at the peek
    await action.click();
    await expect(sheet).toHaveAttribute('data-snap', 'full');
    await expect(page.getByLabel('Measured methane')).toBeFocused();
  });
});

test.describe('phone sheet scrolling (PLAN_V2_1 B1)', () => {
  test('a swipe up on the price chips reaches the results, and "See the results" puts the headline in view', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('./#/mine/bccl-moonidih');
    const sheet = page.locator('.v2-sheet');
    await expect(sheet.getByRole('heading', { level: 1, name: 'Moonidih' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Show more of the panel' }).click();
    await sheet.getByRole('button', { name: 'Show more of the panel' }).click();
    await expect(sheet).toHaveAttribute('data-snap', 'full');
    await sheet.getByRole('button', { name: 'Run the model' }).click();
    await expect(page.getByTestId('v2-results')).toBeVisible();

    // Touch swipes that start on the benchmark price chips, in the lower half of the sheet: the body scrolls to its end,
    // then the scroll carries on to the page.
    const chips = sheet.getByRole('group', { name: 'Benchmark prices' });
    await chips.scrollIntoViewIfNeeded();
    const b = (await chips.boundingBox())!;
    const x = Math.round(b.x + b.width / 2);
    const y = Math.round(b.y + b.height / 2);
    const cdp = await ctx.newCDPSession(page);
    const dist = -400;
    for (let swipe = 0; swipe < 7; swipe++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dist * i) / 10 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(350);
    }
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

    await page.evaluate(() => window.scrollTo(0, 0));
    await sheet.getByRole('button', { name: 'See the results' }).click();
    await expect(page.getByTestId('results-breakeven')).toBeInViewport();
    await ctx.close();
  });
});

/* ---------- screenshots (at most 6), only with V2_HOME_SHOTS=1 ---------- */

const SHOTS = process.env.V2_HOME_SHOTS === '1';
const OUT = resolve(ROOT, 'shots/step-v2-6');

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1200);
}

test.describe('screenshots', () => {
  test.skip(!SHOTS, 'set V2_HOME_SHOTS=1');
  test.describe.configure({ mode: 'serial' });

  test('desktop', async ({ browser }) => {
    mkdirSync(OUT, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto('./#/');
    await settle(page);
    await page.screenshot({ path: `${OUT}/v2-home-1440.png` });

    await search(page, 'moo');
    await settle(page);
    await panel(page).getByRole('button', { name: 'Run the model' }).click();
    await settle(page);
    await page.screenshot({ path: `${OUT}/v2-mine-1440.png` });

    await scrollToResults(page);
    await page.screenshot({ path: `${OUT}/v2-results-1440.png` });
    writeFileSync(`${OUT}/README.txt`, 'Step 6 screenshots, from e2e/v2/home.spec.ts with V2_HOME_SHOTS=1.\n');
    await ctx.close();
  });

  test('phone', async ({ browser }) => {
    mkdirSync(OUT, { recursive: true });
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    await page.goto('./#/');
    await settle(page);
    await page.screenshot({ path: `${OUT}/v2-home-390.png` });
    await search(page, 'moo');
    await settle(page);
    await page.locator('.v2-sheet').getByRole('button', { name: 'Run the model' }).click();
    await page.locator('.v2-sheet').getByRole('button', { name: 'Show more of the panel' }).click();
    await settle(page);
    await page.screenshot({ path: `${OUT}/v2-phone-sheet-half-390.png` });
    await ctx.close();
  });
});
