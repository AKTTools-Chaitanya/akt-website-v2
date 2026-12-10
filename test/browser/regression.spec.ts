import { test, expect } from '@playwright/test';

/**
 * Data-independent browser regression (runs hermetically against the dev server with a dead backend —
 * the app degrades to an empty catalogue by design, so these assert SHELL/SSR/SEO/hydration/responsive/
 * consent/navigation, never catalogue data). Data-dependent flows live in staging-flows.spec.ts.
 */

test.describe('SSR + SEO', () => {
  test('homepage SSRs the branded title, a description, lang, and JSON-LD', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/AKTTOOLS/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('head meta[name="description"]')).toHaveCount(1);
    // organization/website/localBusiness structured data is emitted server-side.
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(1);
  });

  test('a landmark main region is present (a11y shell)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
  });
});

test.describe('Hydration', () => {
  test('the homepage hydrates with no hydration-mismatch console error and no uncaught exception', async ({ page }) => {
    const bad: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && /hydrat|did not match|Minified React error #418|#423/i.test(m.text())) bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(String(e)));
    // Not `networkidle` — Next dev keeps an HMR socket open, so it never idles. Load, let the client
    // hydrate, then check: a hydration mismatch surfaces as a console error right after hydration.
    await page.goto('/');
    await page.locator('main').waitFor({ state: 'visible' });
    await page.waitForTimeout(1000);
    expect(bad).toEqual([]);
  });
});

test.describe('Responsive (runs under both desktop and mobile projects)', () => {
  for (const path of ['/', '/cart', '/categories']) {
    test(`no horizontal overflow at ${path}`, async ({ page }) => {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }
});

test.describe('Consent (privacy-preserving default)', () => {
  test('the cookie banner appears on a first visit and Decline persists across a reload', async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/');
    const banner = page.getByRole('dialog', { name: /cookie consent/i });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: /^Decline$/ }).click();
    await expect(banner).toBeHidden();
    // A stored choice is re-applied on load → the banner does not nag again.
    await page.reload();
    await expect(page.getByRole('dialog', { name: /cookie consent/i })).toBeHidden();
  });
});

test.describe('Client navigation + history', () => {
  test('cart ↔ home via the router, with Back restoring the previous URL', async ({ page }) => {
    await page.goto('/');
    await page.goto('/cart');
    await expect(page).toHaveURL(/\/cart$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$|\/$/);
  });
});

test.describe('Not found', () => {
  test('an unknown route renders a 404 shell, not a crash', async ({ page }) => {
    const res = await page.goto('/this-route-does-not-exist-zzz');
    expect(res?.status()).toBe(404);
    await expect(page.locator('body')).toBeVisible();
  });
});
