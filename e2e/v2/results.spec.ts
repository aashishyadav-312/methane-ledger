/// <reference lib="dom" />
/*
 * Step 7: the results dashboard. The app does not route to the test route, so this spec builds the dashboard's own
 * harness (src/v2/results/harness) with Vite, serves it, and opens `#/__results?m=<id>` on it.
 *
 * Screenshots for the PR: V2_RESULTS_SHOTS=1 npx playwright test e2e/v2/results.spec.ts -g screenshots
 */
import { expect, test, type Page } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview, type PreviewServer } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const HARNESS = 'src/v2/results/harness/index.html';
const MOONIDIH = 'bccl-moonidih';

declare global {
  interface Window {
    __results?: { setPrice(usdPerT: number): void; editCount(): number };
  }
}

test.describe.configure({ mode: 'default' });

let server: PreviewServer | null = null;
let outDir = '';
let base = '';

const freePort = () =>
  new Promise<number>((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => res(port));
    });
  });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  outDir = mkdtempSync(join(tmpdir(), 'v2-results-harness-'));
  await build({
    configFile: false,
    root: ROOT,
    base: './',
    logLevel: 'error',
    plugins: [react()],
    build: { outDir, emptyOutDir: true, rollupOptions: { input: resolve(ROOT, HARNESS) } },
  });
  const port = await freePort();
  server = await preview({
    configFile: false,
    root: ROOT,
    base: './',
    logLevel: 'error',
    build: { outDir },
    preview: { port, strictPort: true, host: '127.0.0.1' },
  });
  base = `http://127.0.0.1:${port}/${HARNESS}`;
});

test.afterAll(async () => {
  await server?.close();
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

const FONT_HOSTS = /fonts\.(googleapis|gstatic)\.com/;

/**
 * Opens `#/__results?<query>` with fonts blocked (they are not under test) and console errors collected. The default
 * is Moonidih with power worth 100 USD a MWh (`pp=100`): engines win from 2030, the break-even is above zero, and the
 * 30% grant structure is below it, so the count-up, the NPV crossing, the closure crossover and a "Pays without
 * credits" structure all have something to show. The v3 defaults have their own tests below.
 */
async function open(page: Page, query = `m=${MOONIDIH}&pp=100`, opts: { fonts?: boolean } = {}) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !FONT_HOSTS.test(m.text()) && !FONT_HOSTS.test(m.location().url)) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  if (!opts.fonts) await page.route(FONT_HOSTS, (r) => r.abort());
  await page.goto(`${base}#/__results?${query}`);
  await expect(page.getByTestId('results-v2')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__results));
  return errors;
}

// PLAN_V2_1 B4: E is below zero (−$1.49), so it shows $0.00 and says "Pays without credits".
const BREAKEVEN = '$3.46';
const STRUCTURES = { A: BREAKEVEN, B: '$9.55', C: '$3.74', D: '$0.00', E: '$0.00' } as const;
const structureValue = (page: Page, k: string) => page.getByTestId(`structure-${k}-value`);
/** The dash offset of the closure chart's engines line: 1 undrawn, 0 drawn. */
const lineOffset = (page: Page) =>
  page
    .locator('[data-testid="chart-closure"] .v2r-line--power')
    .evaluate((el) => Number(el.getAttribute('stroke-dashoffset')));

test.describe('results dashboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Moonidih: the closure chart crossover reads 2030, and the mine is ringed', async ({ page }) => {
    const errors = await open(page);
    await page.getByTestId('chart-closure').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('closure-crossover')).toHaveText('Engines cheaper from 2030');
    await expect(page.getByTestId('closure-flare-zone')).toHaveAttribute(
      'aria-label',
      'Closing by 2029: a flare is cheaper',
    );
    await expect(page.getByTestId('closure-mine-point')).toHaveText(`Moonidih, 2034: ${BREAKEVEN}`);
    await expect(page.getByTestId('closure-offscale')).toHaveText('Values above $30 are clipped; see the table.');
    expect(errors).toEqual([]);
  });

  test('the five structures: A $3.46, B $9.55, C $3.74, D $0.00, E (30%) $0.00, pays without credits', async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId('chart-structures').scrollIntoViewIfNeeded();
    for (const [k, v] of Object.entries(STRUCTURES)) await expect(structureValue(page, k)).toHaveText(v);
    await expect(page.getByTestId('structure-E')).toContainText('A 30% grant');
    await expect(page.getByTestId('results-breakeven')).toHaveText(BREAKEVEN);
  });

  test('charts draw once when 40% visible: the tornado waits below the fold, then grows', async ({ page }) => {
    await open(page);
    const firstTornadoBar = page.locator('[data-testid="tornado-row"] rect').first();
    // Below the fold: still at its baseline (scaled to 0).
    await expect(firstTornadoBar).toHaveAttribute('transform', /scale\(0 1\)/);
    await page.getByTestId('chart-tornado').scrollIntoViewIfNeeded();
    await expect(firstTornadoBar).not.toHaveAttribute('transform', /.+/, { timeout: 3000 });
    // The headline counted up to the break-even.
    await expect(page.getByTestId('results-breakeven')).toHaveText(BREAKEVEN);
  });

  test('a re-run morphs values in place, with no redraw from zero', async ({ page }) => {
    await open(page);
    await page.getByTestId('chart-closure').scrollIntoViewIfNeeded();
    await expect.poll(() => lineOffset(page)).toBe(0);
    await page.getByTestId('chart-structures').scrollIntoViewIfNeeded();
    await expect(structureValue(page, 'D')).toHaveText('$0.00');
    await page.evaluate(() => window.__results!.setPrice(7));
    // Lines stay drawn through the re-run.
    expect(await lineOffset(page)).toBe(0);
    await expect(page.getByTestId('results-verdict')).toHaveText('Covered at $7');
    await expect(page.getByTestId('chart-structures')).toContainText('Your price $7');
    // The project break-even does not depend on the price; A stays put.
    await expect(structureValue(page, 'A')).toHaveText(BREAKEVEN);
  });

  test('a negative structure shows "Pays without credits" and its tip', async ({ page }) => {
    await open(page);
    await page.getByTestId('chart-structures').scrollIntoViewIfNeeded();
    const note = page.getByTestId('structure-E-free');
    await expect(note).toContainText('Pays without credits');
    await note.getByRole('button').focus();
    await expect(note.getByRole('tooltip')).toHaveText(
      'The break-even is below zero: power sales cover all costs with $1.49 a tonne to spare, so any credit price is extra margin. A project that pays without credits may not qualify for them: a standard can rule the credits not additional.',
    );
  });

  test('the economics card shows the discount rate that was set', async ({ page }) => {
    await open(page, `m=${MOONIDIH}&pp=100&dr=0.12`);
    const card = page.getByTestId('results-economics');
    await expect(card.getByTestId('econ-discount')).toContainText('12%');
    await expect(card.getByTestId('econ-gwp')).toContainText('28 (100-year, AR5)');
    await expect(card.getByTestId('econ-npv')).toBeVisible();
  });

  test('the NPV chart marks $7, $11 and $15', async ({ page }) => {
    await open(page);
    for (const p of [7, 11, 15]) await expect(page.getByTestId(`npv-mark-${p}`)).toBeAttached();
    await expect(page.getByTestId('npv-zero')).toContainText(`Break-even ${BREAKEVEN}`);
  });

  test('the summary bar is at most 96px, with a 72px mini map', async ({ page }) => {
    await open(page);
    expect((await page.getByTestId('results-summary').boundingBox())!.height).toBeLessThanOrEqual(96);
    expect((await page.getByTestId('results-minimap').locator('svg').boundingBox())!.width).toBe(72);
    const body = (await page.locator('.v2r-body').boundingBox())!;
    expect(body.width).toBeLessThanOrEqual(1180);
  });

  test('Edit inputs calls back', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Edit inputs' }).click();
    expect(await page.evaluate(() => window.__results!.editCount())).toBe(1);
  });

  test('desktop is two columns, in the order of PLAN_V2_1 B6', async ({ page }) => {
    await open(page);
    const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
    const econ = await box('results-economics');
    const closure = await box('chart-closure');
    const npv = await box('chart-npv');
    const credits = await box('chart-credits');
    const waterfall = await box('chart-waterfall');
    const structures = await box('chart-structures');
    const tornado = await box('chart-tornado');
    const sameRow = (a: { y: number }, b: { y: number }) => expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    sameRow(econ, closure);
    sameRow(npv, credits);
    sameRow(waterfall, structures);
    expect(closure.x).toBeGreaterThan(econ.x + econ.width - 1);
    expect(credits.x).toBeGreaterThan(npv.x + npv.width - 1);
    expect(structures.x).toBeGreaterThan(waterfall.x + waterfall.width - 1);
    expect(npv.y).toBeGreaterThan(econ.y);
    expect(waterfall.y).toBeGreaterThan(npv.y);
    expect(tornado.y).toBeGreaterThan(waterfall.y);
    expect(tornado.width).toBeGreaterThan(econ.width * 1.8);
  });
});

test.describe('reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('shows final values immediately, with charts fully drawn', async ({ page }) => {
    await open(page);
    // Read once, with no waiting: nothing counts up or draws in.
    expect(await page.getByTestId('results-breakeven').textContent()).toBe(BREAKEVEN);
    expect(await structureValue(page, 'B').textContent()).toBe(STRUCTURES.B);
    expect(await structureValue(page, 'E').textContent()).toBe(STRUCTURES.E);
    expect(await lineOffset(page)).toBe(0);
    expect(await page.locator('[data-testid="tornado-row"] rect[transform]').count()).toBe(0);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('one column, no sideways scroll', async ({ page }) => {
    const errors = await open(page);
    const credits = await page.getByTestId('chart-credits').boundingBox();
    const waterfall = await page.getByTestId('chart-waterfall').boundingBox();
    expect(waterfall!.y).toBeGreaterThan(credits!.y + credits!.height);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // PLAN_V2_1 B3: the summary bar is at most 15% of the viewport, with a 44px mini map.
    expect((await page.getByTestId('results-summary').boundingBox())!.height).toBeLessThanOrEqual(0.15 * 844);
    expect((await page.getByTestId('results-minimap').locator('svg').boundingBox())!.width).toBe(44);
    expect(errors).toEqual([]);
  });
});

test.describe('AMP Colliery estimate', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('on the v2 reference project (every stream): its own break-even, and engines never win', async ({ page }) => {
    await open(page, 'm=bccl-amp-colliery&pd=all');
    await expect(page.getByTestId('results-breakeven')).toHaveText('$58.23');
    await expect(page.getByTestId('closure-crossover')).toHaveCount(0);
    await expect(page.getByText('Estimated inputs')).toBeVisible();
  });

  test('at the defaults (cheapest project): only 0.04 Mt is mined underground, so it needs $33.52', async ({
    page,
  }) => {
    await open(page, 'm=bccl-amp-colliery');
    await expect(page.getByTestId('results-breakeven')).toHaveText('$33.52');
    await expect(page.getByTestId('results-verdict')).toHaveText('Short by $18.52 a tonne');
    await expect(page.getByTestId('closure-crossover')).toHaveCount(0);
  });
});

test.describe('Moonidih at the defaults (cheapest project)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('drained gas and gas after closure to a flare, ventilation air left out: it needs $9.60', async ({ page }) => {
    await open(page, `m=${MOONIDIH}`);
    await expect(page.getByTestId('results-breakeven')).toHaveText('$9.60');
    await expect(page.getByTestId('results-verdict')).toHaveText('Covered at $15');
  });
});

test.describe('screenshots', () => {
  // V2_RESULTS_SHOTS=1 writes all four; a comma list (v2-results-390,v2-results-reveal) re-shoots only those.
  const SHOTS = process.env.V2_RESULTS_SHOTS ?? '';
  test.skip(!SHOTS, 'Set V2_RESULTS_SHOTS=1 to write the Step 7 screenshots.');
  const OUT = resolve(ROOT, 'shots/step-v2-7');
  const wanted = (name: string) => SHOTS === '1' || SHOTS.split(',').includes(name);

  test('screenshots', async ({ browser }) => {
    test.setTimeout(180_000);
    mkdirSync(OUT, { recursive: true });
    const ready = async (page: Page) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
    };
    const full = async (name: string, w: number, h: number) => {
      if (!wanted(name)) return;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await open(page, `m=${MOONIDIH}&freeze=8`, { fonts: true });
      await ready(page);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      await ctx.close();
    };
    await full('v2-results-1440', 1440, 900);
    await full('v2-results-390', 390, 844);

    if (wanted('v2-results-closure-2x')) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await open(page, `m=${MOONIDIH}&freeze=8&mini=0`, { fonts: true });
      await ready(page);
      await page.getByTestId('chart-closure').screenshot({ path: `${OUT}/v2-results-closure-2x.png` });
      await ctx.close();
    }

    // Contact sheet of the reveal at frozen times: one image of the charts at 0, 0.4 and 0.8 seconds.
    if (!wanted('v2-results-reveal')) return;
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const secs = [0, 0.4, 0.8];
    const pngs: string[] = [];
    for (const s of secs) {
      await open(page, `m=${MOONIDIH}&freeze=${s}`, { fonts: true });
      await ready(page);
      await page.getByTestId('chart-closure').scrollIntoViewIfNeeded();
      const top = await page.getByTestId('chart-closure').boundingBox();
      pngs.push(
        (
          await page.screenshot({
            fullPage: true,
            clip: { x: 0, y: top!.y + (await scrollY(page)) - 24, width: 1440, height: 1240 },
          })
        ).toString('base64'),
      );
    }
    const cell = 720;
    const html = `<body style="margin:0;background:#fff;font:14px sans-serif"><div style="display:flex;gap:8px;padding:8px">${pngs
      .map(
        (b, i) =>
          `<figure style="margin:0;width:${cell}px"><img style="width:100%;display:block;border:1px solid #ccc" src="data:image/png;base64,${b}"><figcaption>${secs[i]} s</figcaption></figure>`,
      )
      .join('')}</div></body>`;
    const sheetPath = join(outDir, 'sheet.html');
    writeFileSync(sheetPath, html);
    const sheet = await ctx.newPage();
    await sheet.setViewportSize({ width: 3 * (cell + 8) + 8, height: 400 });
    await sheet.goto(`file://${sheetPath}`);
    await sheet.screenshot({ path: `${OUT}/v2-results-reveal.png`, fullPage: true });
    await ctx.close();
  });
});

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
