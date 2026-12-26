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
    test.setTimeout(90_000); // the dev server compiles each route on first use
    // Item count: in the header on desktop, in the bottom bar on phones. Absent for an empty cart.
    const badge = page.locator('button[aria-label="Open cart"]:visible, nav a[href="/cart"]:visible').locator('span').filter({ hasText: /^\d+$/ }).last();
    // Open the page twice, waiting for the cart each time. On a first visit the dev server reads the cart
    // twice (React strict mode) and each read issues its own guest id, so an item added in between can be
    // saved under the id that is then replaced. The second visit already has one.
    for (let visit = 0; visit < 2; visit++) {
      const cartRead = page.waitForResponse((r) => r.url().endsWith('/api/cart') && r.ok(), { timeout: 45_000 });
      await page.goto('/');
      await cartRead;
    }
    await page.getByRole('button', { name: /^Add .+ to cart$/ }).first().click();
    await expect(badge).toBeVisible({ timeout: 20_000 });
    const before = await badge.innerText();
    // Let the server accept the line before reloading, or the reload can cancel the request.
    const savedLines = () => page.evaluate(async () => (await (await fetch('/api/cart')).json()).data?.items?.length ?? 0);
    await expect.poll(savedLines, { timeout: 20_000 }).toBe(1);
    await page.reload();
    await expect(badge).toHaveText(before, { timeout: 20_000 });
    // Leave no test cart behind on staging.
    const cleared = await page.evaluate(() => fetch('/api/cart/clear', { method: 'POST' }).then((r) => r.status));
    expect(cleared).toBe(200);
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
