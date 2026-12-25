import { test, expect } from '@playwright/test';
import { open, screens, start } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.problems = [];
  page.on('pageerror', error => page.problems.push(error.message));
  page.on('request', request => {
    if (/firestore\.googleapis|identitytoolkit\.googleapis|securetoken\.googleapis|generativelanguage\.googleapis/.test(request.url())) page.problems.push(request.url().split('?')[0]);
  });
  await start(page);
});
test.afterEach(({ page }) => { expect(page.problems).toEqual([]); });

test('all screens open and service changes reset on reload', async ({ page, isMobile }) => {
  expect(await page.locator('main').innerText()).not.toMatch(/(?:AM\s+AM|PM\s+PM)/);
  for (const name of screens) {
    await open(page, name, isMobile);
    await expect(page.locator('main')).not.toContainText('Something went wrong');
  }
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  await page.getByPlaceholder('e.g. Overnight Stay').fill('Regression service');
  await page.getByPlaceholder('e.g. 500').fill('555');
  await page.getByRole('button', { name: 'Save Service', exact: true }).click();
  await expect(page.getByText('Regression service', { exact: true })).toBeVisible();
  await page.reload();
  await start(page);
  await open(page, 'Settings & Backup', isMobile);
  await expect(page.getByText('Regression service', { exact: true })).toHaveCount(0);
});

test('unfinished drafts are gone after Reset demo', async ({ page, isMobile }) => {
  await open(page, 'Errands & Pabili', isMobile);
  await page.getByRole('button', { name: 'New errand', exact: true }).click();
  await page.getByPlaceholder('e.g. Weekly groceries').fill('Left halfway');
  await expect(page.getByText(/Draft saved/i).first()).toBeVisible();
  await open(page, 'Dashboard', isMobile);
  await expect(page.getByRole('button', { name: /Unfinished drafts/i })).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Good day!' })).toBeVisible();
  await expect(page.getByText('Quick Reminders')).toBeVisible();
  await expect(page.getByRole('button', { name: /Unfinished drafts/i })).toHaveCount(0);
});

test('the sample banner sits beside the sidebar and nothing personal is shown', async ({ page, isMobile }) => {
  const banner = page.getByRole('note').filter({ hasText: 'fictional records only' });
  await expect(banner).toBeVisible();
  if (!isMobile) expect((await banner.boundingBox()).x).toBeGreaterThanOrEqual(200);
  await expect(page.locator('main')).not.toContainText('In Loving Memory');
});
