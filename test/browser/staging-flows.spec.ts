import { test, expect } from '@playwright/test';

/**
 * Data-dependent browser flows — require a REAL staging backend (and, for checkout, the Cashfree
 * sandbox). They are SKIPPED unless AKT_PW_STAGING=1 AND API_BASE_URL points at staging, so a normal
 * hermetic `npx playwright test` run does not execute them (the dead-backend server has no catalogue).
 *
 *   API_BASE_URL=https://<staging-host> AKT_PW_STAGING=1 npx playwright test
 *
 * These mirror the New App's browser-return / restore behaviours mapped to the web (visibility return,
 * refresh/restore, cart persistence). Checkout/payment steps must use the Cashfree SANDBOX only.
 */
const staging = process.env.AKT_PW_STAGING === '1' && !!process.env.API_BASE_URL;

test.describe('Staging browser flows', () => {
  test.skip(!staging, 'needs a real staging backend (AKT_PW_STAGING=1 + API_BASE_URL)');

  test('a product added to the cart survives a full page reload (cart persistence)', async ({ page }) => {
    await page.goto('/');
    // Add the first shelf product, then reload and assert the cart count persisted.
    const add = page.getByRole('button', { name: /add .* to cart/i }).first();
    await add.click();
    const countBefore = await page.getByTestId('cart-count').innerText().catch(() => '');
    await page.reload();
    const countAfter = await page.getByTestId('cart-count').innerText().catch(() => '');
    expect(countAfter).toBe(countBefore);
    expect(countAfter).not.toBe('');
  });

  test('returning to the tab re-checks an in-flight payment, never fabricating a result (visibility return)', async ({ page }) => {
    // Placeholder for the resume/visibility-return flow: drive checkout to the processing screen, then
    // dispatch visibilitychange and assert the screen re-checks the backend and never claims "paid"
    // without backend confirmation. Requires a seeded staging order; wired when staging creds are provided.
    test.skip(true, 'requires a seeded staging order + Cashfree sandbox session');
    void page;
  });
});
