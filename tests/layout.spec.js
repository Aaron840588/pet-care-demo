import { test, expect } from '@playwright/test';
import { start } from './helpers.js';

// The app hides sideways overflow, so cut-off content never shows a scrollbar.
// Measure it instead, at the widths between the phone and desktop projects.
for (const width of [800, 1024, 1280]) {
  test(`no screen is cut off at ${width}px`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Uses the desktop sidebar');
    await page.setViewportSize({ width, height: 800 });
    await start(page);
    const items = page.locator('.sidebar nav button');
    await expect(items).toHaveCount(12); // 11 screens, then "Restart sample session"
    const cutOff = [];
    for (let i = 0; i < 11; i++) {
      await items.nth(i).click();
      await expect(items.nth(i)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('main h1')).toBeVisible();
      const over = await page.locator('main').evaluate(main => Math.max(0, ...[...main.querySelectorAll('*')].filter(el => {
        for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
          if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return false;
        }
        return el.getBoundingClientRect().width > 0;
      }).map(el => Math.round(el.getBoundingClientRect().right - innerWidth))));
      if (over > 1) cutOff.push(`${await items.nth(i).textContent()}: ${over}px`);
    }
    expect(cutOff).toEqual([]);
  });
}
