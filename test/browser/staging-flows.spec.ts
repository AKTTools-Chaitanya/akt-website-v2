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

  /* --------------------------------------------------------------------------------------------------
   * AKT-V2-P1 audit journeys (the three customer-visible behaviours corrected in this branch). The
   * interactive payment steps use the Cashfree SANDBOX only and need a seeded staging order + a
   * signed-in session, so the money step stays a documented skip; the copy/invariant assertions around
   * it run against staging as soon as a seeded fixture is provided.
   * ------------------------------------------------------------------------------------------------ */

  test('AKT-V2-P1-01: a terminated order is never re-used — the next same-basket checkout is payable', async ({ page }) => {
    // Journey: place → let Cashfree TERMINATE the order (sandbox) → return to /checkout on the SAME
    // basket. Expectation: the identity was flagged terminal (backend-authoritative), so a fresh
    // client_order_ref is minted and the Pay control starts a NEW payable order — never the dead
    // "Order reserved — payment not started" dead-end. The terminate step needs the sandbox.
    test.skip(true, 'requires a seeded staging order driven to TERMINATED via the Cashfree sandbox');
    void page;
  });

  test('AKT-V2-P1-02: closing the Cashfree sheet returns to a processing screen that never claims paid', async ({ page }) => {
    // Journey: place → open the Cashfree sheet → close it (definitive cancel). Expectation: the
    // processing/resume screen shows, the backend status is re-read, and the screen NEVER shows
    // "Payment successful" without a backend-confirmed PAID. The wallet-safe assurance is present.
    test.skip(true, 'requires a seeded staging order + Cashfree sandbox session');
    // When wired, after reaching the processing screen:
    //   await expect(page.getByText('Your wallet money is safe.')).toBeVisible();
    //   await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeHidden();
    void page;
  });

  test('AKT-V2-P1-03: the wallet row never shows a bare "₹0 available" while money is held', async ({ page }) => {
    // Journey: with an outstanding same-basket order holding wallet money, open /checkout. Expectation:
    // the wallet row explains the hold ("Applied to this order" / held + "safe, released if the payment
    // doesn't complete"), and never renders the misleading bare "₹0 available". Needs a seeded order.
    test.skip(true, 'requires a seeded staging order with a committed wallet hold');
    // When wired, on the checkout review with a held wallet amount:
    //   const row = page.getByText(/wallet/i).first();
    //   await expect(page.getByText(/₹0\s*available/)).toHaveCount(0);
    //   await expect(page.getByText(/Applied to this order|held for this order/)).toBeVisible();
    void page;
  });
});
