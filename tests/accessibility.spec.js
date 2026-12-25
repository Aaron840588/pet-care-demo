import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { open, screens, start } from './helpers.js';

const forms = [['Clients', '+ Add Client'], ['Schedule', '+ Add Booking'], ['Schedule', '+ Request'], ['Errands & Pabili', 'New errand'], ['Own Pets', '+ Add pet'], ['Own Pets', '+ Add donation']];

async function problems(page, where) {
  // Measure settled colours, not a half-finished entrance animation.
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.flatMap(v => v.nodes.map(n => `${where}: ${v.id} ${n.target.join(' ')}`));
}

test('every screen passes the accessibility scan', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await start(page);
  const found = await problems(page, 'Today');
  for (const tab of ['Tomorrow', 'Week', 'Wrap up']) {
    await page.getByRole('group', { name: 'Plan visits' }).getByRole('button', { name: tab, exact: true }).click();
    found.push(...await problems(page, tab));
  }
  for (const name of screens) {
    await open(page, name, isMobile);
    found.push(...await problems(page, name));
  }
  expect(found).toEqual([]);
});

test('every main form passes the accessibility scan', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const found = [];
  for (const [screen, button] of forms) {
    await start(page);
    await open(page, screen, isMobile);
    await page.getByRole('button', { name: button, exact: true }).click();
    found.push(...await problems(page, `${screen} ${button}`));
  }
  await start(page);
  await open(page, 'Clients', isMobile);
  await page.getByRole('button', { name: /Demo Client A/ }).first().click();
  found.push(...await problems(page, 'Client page'));
  expect(found).toEqual([]);
});
