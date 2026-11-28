/// <reference lib="dom" />
/*
 * PLAN_V2_1 A3: the state and company view, reached from search. Runs against the built app.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const data = JSON.parse(readFileSync(resolve(ROOT, 'src/generated/v2/mines_v2.json'), 'utf8')) as {
  mines: { id: string; name: string; state: string; company: string; runoutYear: number | null; expectedClosureYear?: number | null }[];
};
const maharashtra = data.mines.filter((m) => m.state === 'Maharashtra');

const area = (page: import('@playwright/test').Page) => page.getByTestId('v2-area');

test.describe('state and company view', () => {
  test('"maharashtra", Enter opens the state view with 44 mines in run-out order', async ({ page }) => {
    await page.goto('./#/');
    const box = page.getByRole('combobox', { name: 'Search mines' });
    await box.fill('maharashtra');
    const options = page.getByRole('option');
    await expect(options.first()).toContainText('Maharashtra, state, 44 mines');
    await expect(page.locator('.v2-search-count')).toHaveText('44 mines');
    await box.press('Enter');
    await expect(page).toHaveURL(/#\/state\/maharashtra$/);
    await expect(area(page).getByRole('heading', { level: 1, name: 'Maharashtra' })).toBeVisible();

    const rows = area(page).locator('tbody tr');
    await expect(rows).toHaveCount(maharashtra.length);
    expect(maharashtra.length).toBe(44);
    const years = await rows.evaluateAll((trs) =>
      trs.map((tr) => {
        const t = tr.querySelectorAll('td')[2].textContent ?? '';
        return /^\d{4}$/.test(t) ? Number(t) : Number.POSITIVE_INFINITY;
      }),
    );
    expect(years).toEqual([...years].sort((a, b) => a - b));

    // A column head sorts: "Mine" A to Z, then Z to A.
    const nameHead = area(page).getByRole('button', { name: 'Mine', exact: true });
    await nameHead.click();
    const names = await rows.locator('th a').allTextContents();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    await nameHead.click();
    const back = await rows.locator('th a').allTextContents();
    expect(back).toEqual([...names].sort((a, b) => b.localeCompare(a)));
    await expect(area(page).getByRole('columnheader', { name: 'Mine' })).toHaveAttribute('aria-sort', 'descending');
  });

  test('the state view draws district lines and a darker state boundary, and zooms to the mines', async ({ page }) => {
    const scale = () =>
      page.evaluate(() => Number(/scale\(([\d.]+)\)/.exec(document.querySelector('.mmv2-base g')!.getAttribute('transform') ?? '')?.[1]));
    await page.goto('./#/');
    const fit = await scale();
    await page.evaluate(() => (window.location.hash = '#/state/maharashtra'));
    await expect(page.locator('.mmv2-area-state')).toHaveCount(1);
    await expect.poll(() => page.locator('.mmv2-area-district').count()).toBe(35);
    // The map is on the cluster of mines, not the whole state: well past the all-India zoom.
    await expect.poll(scale).toBeGreaterThan(fit * 5);
  });

  test('the info tips carry the definitions', async ({ page }) => {
    await page.goto('./#/state/maharashtra');
    await area(page).getByRole('button', { name: 'What is the expected closure?' }).click();
    await expect(page.getByRole('tooltip').filter({ hasText: 'FY2026-27 target output' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip').filter({ hasText: 'FY2026-27 target output' })).toBeHidden();
    await expect(page).toHaveURL(/#\/state\/maharashtra$/); // the first Esc only closed the tip
    await area(page).getByRole('button', { name: 'What is the run-out year?' }).focus();
    await expect(page.getByRole('tooltip').filter({ hasText: 'FY2025-26 output' })).toBeVisible();
  });

  test('a row opens the mine, and Esc on the area returns home', async ({ page }) => {
    await page.goto('./#/state/maharashtra');
    const first = area(page).locator('tbody tr').first();
    const id = await first.getAttribute('data-mine');
    await first.click();
    await expect(page).toHaveURL(new RegExp(`#/mine/${id}`));
    await page.goto('./#/state/maharashtra');
    await expect(area(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/$/);
    await expect(area(page)).toHaveCount(0);
  });

  test('"bccl" opens the company view, and the dots outside it dim', async ({ page }) => {
    await page.goto('./#/');
    const box = page.getByRole('combobox', { name: 'Search mines' });
    await box.fill('bccl');
    await expect(page.getByRole('option').first()).toContainText('BCCL, Bharat Coking Coal, 31 mines');
    await box.press('Enter');
    await expect(page).toHaveURL(/#\/company\/BCCL$/);
    await expect(area(page).locator('tbody tr')).toHaveCount(31);
    await expect(page.locator('.mmv2-dot.is-out').first()).toBeAttached();
    await expect(page.locator('.mmv2-dot[data-id="bccl-moonidih"]')).not.toHaveClass(/is-out/);
  });
});
