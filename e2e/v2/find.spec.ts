/// <reference lib="dom" />
/*
 * "Find a mine" (#/find): from the home's links to the list, a mine at the buyer's price, and back. Runs against the
 * built app.
 */
import { expect, test } from '@playwright/test';

const panel = (page: import('@playwright/test').Page) => page.getByTestId('v2-find');

test.describe('find a mine', () => {
  test('the home link lists the mines that pay at $15, cheapest first, and dims the rest of the map', async ({ page }) => {
    await page.goto('./#/');
    const link = page.getByTestId('v2-home-find').getByRole('link', { name: /Pays at \$15 a tonne/ });
    await expect(link.locator('.v2-find-count')).toHaveText(/^\d+$/);
    const count = Number(await link.locator('.v2-find-count').textContent());
    await link.click();
    await expect(page).toHaveURL(/#\/find\?show=pays&p=15$/);
    await expect(panel(page).getByRole('heading', { level: 1, name: 'Find a mine' })).toBeVisible();
    const rows = panel(page).locator('tbody tr');
    await expect(rows).toHaveCount(count);
    await expect(rows.first()).toContainText('AMP Colliery');
    await expect(rows.nth(1)).toContainText('Moonidih');
    await expect(rows.first()).toContainText('Pays');
    await expect(page.locator('.mmv2.has-area')).toHaveCount(1);
  });

  test('a higher price lists more mines, and the link keeps it', async ({ page }) => {
    await page.goto('./#/find?show=pays&p=15');
    const rows = panel(page).locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    await panel(page).getByRole('button', { name: /\$30$/ }).click();
    await expect(page).toHaveURL(/p=30/);
    await expect.poll(() => rows.count()).toBeGreaterThan(before);
    await expect(page.getByTestId('v2-find-summary')).toContainText('pay at $30 a tonne');
  });

  test('a row opens the mine at the same price with its result, and the mine goes back to the list', async ({ page }) => {
    await page.goto('./#/find?show=works&p=20&state=West%20Bengal');
    const first = panel(page).locator('tbody tr').first();
    const name = (await first.locator('th a').textContent())!.trim();
    await first.locator('th a').click();
    await expect(page).toHaveURL(/#\/mine\/[^?]+\?p=20/);
    await expect(page.getByTestId('v2-breakeven')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('button', { name: 'Back to the list' }).click();
    await expect(page).toHaveURL(/#\/find\?show=works&p=20&state=West\+Bengal$/);
    await expect(panel(page).locator('select').first()).toHaveValue('West Bengal');
  });

  test('a mine whose methane cannot be captured says so in the search', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('combobox', { name: 'Search mines' }).fill('Mahadeopuri');
    await expect(page.getByRole('option').first()).toContainText('Gas too dilute to capture');
  });

  test('× closes the finder back to all of India', async ({ page }) => {
    await page.goto('./#/find?show=works&p=15');
    await panel(page).getByRole('button', { name: 'Close the mine finder' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(panel(page)).toHaveCount(0);
  });
});

test.describe('first visit and the buyer price', () => {
  test('the three-step card shows once, gives way to the legend, and comes back on request', async ({ page }) => {
    await page.goto('./#/');
    const intro = page.getByTestId('v2-intro');
    await expect(intro).toBeVisible();
    await expect(page.getByTestId('v2-legend')).toHaveCount(0);
    await intro.getByRole('button', { name: 'Got it' }).click();
    await expect(intro).toHaveCount(0);
    await expect(page.getByTestId('v2-legend')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('v2-legend')).toBeVisible();
    await expect(page.getByTestId('v2-intro')).toHaveCount(0);
    await page.getByRole('button', { name: 'How to use this' }).click();
    await expect(page.getByTestId('v2-intro')).toBeVisible();
  });

  test("the result card takes the buyer's price and says the margin or the shortfall", async ({ page }) => {
    await page.goto('./#/mine/ecl-jhanjra-project-colliery?p=200');
    const verdict = page.getByTestId('v2-peek-verdict');
    await expect(verdict).toHaveText(/^Pays at \$200, \$[\d.]+ a tonne to spare$/);
    const field = page.getByTestId('v2-peek').getByRole('spinbutton', { name: "Your buyer's price" });
    await field.fill('0');
    await expect(page).toHaveURL(/[?&]p=0(&|$)/);
    // A break-even above zero falls short at $0; one at or below zero still pays.
    const be = (await page.getByTestId('v2-breakeven').textContent()) ?? '';
    const positive = /^\$\d/.test(be) && !be.startsWith('$0.00');
    await expect(verdict).toHaveText(positive ? /^Short by \$[\d.]+ a tonne at \$0$/ : /^Pays at \$0, /);
  });
});
