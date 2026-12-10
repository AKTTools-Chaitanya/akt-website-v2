import { test, expect } from '@playwright/test';

/** Harness smoke — the homepage SSRs a titled shell and never scrolls horizontally. */
test('homepage renders a titled shell', async ({ page }) => {
  const res = await page.goto('/');
  expect(res?.status()).toBeLessThan(400);
  await expect(page).toHaveTitle(/.+/);
  await expect(page.locator('body')).toBeVisible();
});

test('no horizontal overflow at this viewport', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1); // allow a sub-pixel rounding
});
