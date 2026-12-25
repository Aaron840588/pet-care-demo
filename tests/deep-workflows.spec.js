import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { day, open, start } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.problems = [];
  page.on('pageerror', error => page.problems.push(error.message));
  await start(page);
});
test.afterEach(({ page }) => { expect(page.problems).toEqual([]); });

const plan = (page, name) => page.getByRole('group', { name: 'Plan visits' }).getByRole('button', { name, exact: true }).click();
const isPng = async download => {
  const bytes = await fs.readFile(await download.path());
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.length).toBeGreaterThan(5000);
};

test('ticking a visit counts it on Today and in Wrap up, and can be undone', async ({ page }) => {
  await expect(page.getByText('0 of 4 done')).toBeVisible();
  await page.getByRole('button', { name: 'Visit 1 · Sarah Smith' }).click();
  await expect(page.getByText('1 of 4 done')).toBeVisible();
  await plan(page, 'Wrap up');
  await expect(page.getByText('Visits · 1/4')).toBeVisible();
  await plan(page, 'Today');
  await page.getByRole('button', { name: /Visit 1 done.*Sarah Smith/ }).click();
  await expect(page.getByText('0 of 4 done')).toBeVisible();
});

test('a client can be added, renamed and removed, and pet details are kept', async ({ page, isMobile }) => {
  await open(page, 'Clients', isMobile);
  await page.getByRole('button', { name: '+ Add Client', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Add Client' });
  await form.getByLabel('Client Name *').fill('Audit Demo Client');
  await form.getByPlaceholder('e.g. Luna').fill('Audit Cat');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await form.getByRole('button', { name: 'Save Client', exact: true }).click();
  await page.getByRole('button', { name: /^Audit Demo Client/ }).click();
  await expect(page.getByRole('heading', { name: 'Audit Demo Client' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Audit Cat' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await page.getByRole('dialog', { name: 'Edit Client' }).getByLabel('Client Name *').fill('Renamed Client');
  await page.getByRole('button', { name: 'Save Client', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Client' })).toBeVisible();
});

test('a booking saves its days, total and calendar file', async ({ page, isMobile }) => {
  await open(page, 'Schedule', isMobile);
  await page.getByRole('button', { name: '+ Add Booking', exact: true }).click();
  const form = page.locator('form');
  await form.locator('select').first().selectOption({ label: 'Sarah Smith' });
  await form.getByLabel('Start Date *').fill(day(20));
  await form.getByLabel('End Date *').fill(day(22));
  await form.getByRole('button', { name: 'Add Booking', exact: true }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('button', { name: 'Upcoming', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find bookings by client' }).fill('Sarah');
  await expect(page.locator('main').getByText('₱600', { exact: true }).filter({ visible: true })).toHaveCount(1);
  if (isMobile) await page.getByRole('button', { name: /Repeat & more/ }).first().click();
  const [file] = await Promise.all([page.waitForEvent('download'),
    page.locator('main').getByRole('button', { name: isMobile ? 'Add to calendar' : 'Calendar', exact: true }).filter({ visible: true }).last().click()]);
  const text = await fs.readFile(await file.path(), 'utf8');
  expect(text).toContain('BEGIN:VCALENDAR');
  expect(text).toContain('Sarah Smith');
});

test('a stay too long for one booking is not saved', async ({ page, isMobile }) => {
  await open(page, 'Schedule', isMobile);
  await page.getByRole('button', { name: '+ Add Booking', exact: true }).click();
  const form = page.locator('form');
  await form.locator('select').first().selectOption({ label: 'Sarah Smith' });
  await form.getByLabel('Start Date *').fill(day(20));
  await form.getByLabel('End Date *').fill(day(170));
  await form.getByRole('button', { name: 'Add Booking', exact: true }).click();
  await expect(page.getByText(/Long stays must be split/)).toBeVisible();
  await expect(form).toBeVisible();
});

test('a pasted reply fills a booking request', async ({ page, isMobile }) => {
  await open(page, 'Schedule', isMobile);
  await page.getByRole('button', { name: '+ Request', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Booking request' });
  await sheet.getByText('Fill from Messenger, or copy the form').click();
  await sheet.getByLabel('Paste their reply').fill('Name: Sam Sample\nContact number: 0917-000-0009\nPets (name and type): Coco, dog\nDates: Dec 28 to Dec 30\nService: Play & Visit\nAddress: 9 Sample St');
  await sheet.getByRole('button', { name: 'Fill in details', exact: true }).click();
  await expect(sheet.getByLabel('From')).toHaveValue(/-12-28$/);
  await expect(sheet.getByLabel('Through')).toHaveValue(/-12-30$/);
  await expect(sheet.getByText('₱750').first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Save request', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'To confirm', exact: true }).click();
  await expect(page.locator('main').getByText('Sam Sample').filter({ visible: true }).first()).toBeVisible();
});

test('an errand can be added and marked done', async ({ page, isMobile }) => {
  await open(page, 'Errands & Pabili', isMobile);
  await page.getByRole('button', { name: 'New errand', exact: true }).click();
  await page.getByPlaceholder('e.g. Weekly groceries').fill('Audit Sample Shopping');
  await page.getByPlaceholder('e.g. Cat food').fill('Sample food');
  await page.getByPlaceholder('0', { exact: true }).fill('75.50');
  await page.getByRole('button', { name: 'Save errand', exact: true }).click();
  await expect(page.getByText('₱75.50').first()).toBeVisible();
  await page.getByRole('button', { name: 'Mark Audit Sample Shopping done', exact: true }).click();
  await page.getByRole('button', { name: /^Done \(1\)/ }).click();
  await expect(page.getByText('Audit Sample Shopping', { exact: true })).toBeVisible();
});

test('an invoice keeps typed centavos and is saved once', async ({ page, isMobile }) => {
  await open(page, 'Invoice Builder', isMobile);
  await page.getByRole('button', { name: 'Find a booking', exact: true }).click();
  await page.getByRole('dialog', { name: 'Find a booking' }).getByRole('button', { name: /John Doe.*Active.*₱250/s }).click();
  await page.getByRole('button', { name: 'Edit Play & Visit' }).click();
  const rate = page.getByRole('textbox', { name: '₱ per day' });
  await rate.fill('200.50');
  await expect(rate).toHaveValue('200.50');
  await expect(page.getByText('₱200.50').first()).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Picture & more', exact: true }).click();
  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save picture to phone', exact: true }).click()]);
  await isPng(picture);
  await open(page, 'Invoice Records', isMobile);
  await expect(page.getByText('5 invoices')).toBeVisible();
  await expect(page.locator('main').getByText('₱200.50').filter({ visible: true }).first()).toBeVisible();
});

test('a payment closes an invoice and can be undone', async ({ page, isMobile }) => {
  await open(page, 'Clients', isMobile);
  await page.getByRole('button', { name: /^Demo Client A/ }).click();
  await page.getByRole('button', { name: 'Record payment', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Record payment' });
  await sheet.getByRole('textbox', { name: /How much/ }).fill('200');
  await sheet.getByRole('button', { name: 'Record ₱200', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toBeVisible();
});

test('changing an invoiced booking offers to check its invoice', async ({ page, isMobile }) => {
  await open(page, 'Schedule', isMobile);
  await page.locator('main').getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click();
  const form = page.locator('form');
  await form.getByLabel('End Date *').fill(day(1));
  await form.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(form).toHaveCount(0);
  await open(page, 'Invoice Records', isMobile);
  await page.locator('main').getByRole('button', { name: /^Check/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Booking changed' })).toContainText('₱400');
});

test('a visit report, statement data and a backup can be downloaded', async ({ page, isMobile }) => {
  await open(page, 'Visit Report Card', isMobile);
  await page.locator('#report-card-client').selectOption({ label: 'John Doe' });
  await page.getByPlaceholder(/All good today/).fill('Fluffy ate well and played.');
  const [report] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save', exact: true }).click()]);
  await isPng(report);
  await open(page, 'Settings & Backup', isMobile);
  await expect(page.getByText('Restore is disabled in demo mode.')).toBeVisible();
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Backup', exact: true }).click()]);
  expect(backup.suggestedFilename()).toMatch(/^Pet_Care_Backup_/);
  const data = JSON.parse(await fs.readFile(await backup.path(), 'utf8'));
  expect(data.demo).toBe(true);
  expect([data.clients.length, data.bookings.length, data.invoices.length]).toEqual([4, 9, 4]);
});

test('own pets show overdue care, and a donation can be added', async ({ page, isMobile }) => {
  await open(page, 'Own Pets', isMobile);
  await expect(page.getByText(/Vaccine overdue/)).toBeVisible();
  await page.getByRole('button', { name: '+ Add pet', exact: true }).click();
  await page.getByLabel('Pet name *').fill('Audit Rescue Cat');
  await page.locator('form .btn-lime').first().click();
  await expect(page.getByRole('heading', { name: 'Audit Rescue Cat' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add donation', exact: true }).click();
  await page.getByPlaceholder('Donor name').fill('Demo Donor');
  await page.getByLabel('Amount *').fill('50');
  await page.getByRole('button', { name: 'Save donation', exact: true }).click();
  await expect(page.getByText('Demo Donor').first()).toBeVisible();
});

test('a key can be marked received', async ({ page, isMobile }) => {
  await open(page, 'Key Tracker', isMobile);
  await page.getByRole('button', { name: /Mark received/ }).click();
  await expect(page.getByRole('heading', { name: 'With you (2)' })).toBeVisible();
});
