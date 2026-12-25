import { expect } from '@playwright/test';

export const screens = ['Clients', 'Errands & Pabili', 'Schedule', 'Own Pets', 'Key Tracker', 'Invoice Builder', 'Invoice Records', 'Earnings', 'Visit Report Card', 'Settings & Backup'];
const primary = { Dashboard: 'Today', Clients: 'Clients', Schedule: 'Schedule', 'Invoice Builder': 'Invoices' };

export async function start(page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good day!' })).toBeVisible();
}

export async function open(page, name, mobile) {
  if (!mobile) await page.locator('.sidebar').getByRole('button', { name, exact: true }).click();
  else if (primary[name]) await page.locator('.bottom-nav').getByRole('button', { name: primary[name], exact: true }).click();
  else {
    await page.locator('.bottom-nav button[aria-controls]').click();
    await page.getByRole('dialog', { name: 'More sections' }).getByRole('button', { name, exact: true }).click();
  }
  await expect(page.locator('main h1')).toHaveCount(1);
}

// A date some days from now, the way a date field takes it.
export function day(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
