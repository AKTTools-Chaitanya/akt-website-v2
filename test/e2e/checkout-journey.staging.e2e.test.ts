/**
 * LIVE journey contract for Website V2 against STAGING (never production) — the automated shape of the
 * manual "browse → add → cart → checkout → pay" pass. Mirrors the New App's staging e2e journeys.
 *
 * TWO parts, each self-gated:
 *   1. DISCOVERY → ADD-READY (read-only, public): runs with AKT_E2E=1. Resolves a live product through
 *      the SAME adapters the PDP uses (getProductBySlug → toProductDetailView) and feeds it through the
 *      tested buy-control cores (packStepper) — proving a live staging product flows into an addable
 *      control with a sane MOQ pack. No token, no writes.
 *   2. AUTHENTICATED CART → CHECKOUT contract: gated on AKT_E2E=1 AND a throwaway-staging token command
 *      (AKT_E2E_TOKEN_CMD) — SKIPPED otherwise, so `npm test` and a plain AKT_E2E run never authenticate,
 *      never write, and never touch payment. The steps are scaffolded (it.todo) with the exact journey
 *      and its hard safety boundary: STOP before place/pay; any payment contract uses the Cashfree
 *      SANDBOX only (never live keys), per the Phase-2 boundaries. Fill these in with a throwaway staging
 *      customer only — never a real account, never production, never a live payment.
 *
 *   # read-only (no credentials)
 *   API_BASE_URL=https://<staging-host> AKT_E2E=1 npx vitest run --project e2e
 *   # + authenticated contract (throwaway staging token, read via a command, never logged)
 *   API_BASE_URL=https://<staging-host> AKT_E2E=1 \
 *     AKT_E2E_TOKEN_CMD='ssh … "SELECT app_access_token …"' npx vitest run --project e2e
 */
import { describe, it, expect } from 'vitest';
import { getProducts, getProductBySlug } from '@/lib/api';
import { toProductDetailView } from '@/lib/product-detail';
import { packStepper } from '@/lib/pack-stepper';

const e2e = process.env.AKT_E2E === '1';
const d = e2e ? describe : describe.skip;
// The authenticated half needs a throwaway-staging token command; without it, stay skipped (no writes).
const authed = e2e && !!process.env.AKT_E2E_TOKEN_CMD ? describe : describe.skip;

d('Journey · discovery → add-ready against staging (read-only)', () => {
  it('a live listed product resolves to an addable buy control with a sane MOQ pack', async () => {
    const [first] = await getProducts({ type: 'all', limit: 1 });
    expect(first).toBeTruthy();

    const data = await getProductBySlug(String(first.pro_url));
    expect(data?.product?.pro_url).toBe(first.pro_url);

    // The PDP's own derivation — the buy control reads view.pack / view.priceUnavailable from this.
    const view = toProductDetailView(data!);
    expect(view.pack.min).toBeGreaterThanOrEqual(1);
    expect(view.pack.jump).toBeGreaterThanOrEqual(1);
    if (view.pack.max !== null) expect(view.pack.max).toBeGreaterThanOrEqual(view.pack.min);
    expect(typeof view.priceUnavailable).toBe('boolean');

    // Feed the live product through the tested buy-control core (AKT-PACKSTEP). A priced, in-stock
    // product with an empty cart must present the "add" control landing on the pack minimum; a product
    // with no price must present the unavailable control instead — never a silently broken state.
    const step = packStepper({
      pack: view.pack,
      qty: 0,
      available: !view.priceUnavailable, // staging listing is the stock signal here; cart refusal is live-only
      priceUnavailable: view.priceUnavailable,
      soldOutRefusal: false,
    });
    if (view.priceUnavailable) {
      expect(step.mode).toBe('unavailable');
    } else {
      expect(step.mode).toBe('add');
      expect(step.incTo).toBe(view.pack.min); // first add lands on the minimum
    }
  });

  it('the slug round-trips to the SAME product (stable identity for the add)', async () => {
    const [first] = await getProducts({ type: 'all', limit: 1 });
    const data = await getProductBySlug(String(first.pro_url));
    expect(data?.product?.pro_id).toBe(first.pro_id);
  });
});

/**
 * AUTHENTICATED CART → CHECKOUT contract (scaffold). Each step asserts the LIVE staging contract the
 * pure cores were unit-tested against — proving V2 reads/writes the shared backend the same way. Wire
 * with a THROWAWAY staging customer only; read the token from AKT_E2E_TOKEN_CMD (never hard-code or log
 * it). HARD BOUNDARY: stop before placing the order / handing off to payment. Any payment-contract step
 * is Cashfree SANDBOX only — never live keys, never a real charge, never production.
 */
authed('Journey · authenticated cart → checkout contract against staging', () => {
  // Step 1 — add a known in-stock line to the cart with the throwaway token, read it back.
  it.todo('add to cart: a line added via the token appears in get-cart with its MOQ quantity');
  // Step 2 — the OOS contract the cart page relies on (AKT cart OOS gating): an out-of-stock line is
  // returned under out_of_stock_items / summary.unavailable, NOT silently as an in-stock cart item.
  it.todo('out-of-stock contract: an OOS line surfaces as unavailable, never as a normal cart item');
  // Step 3 — the MOV contract (F-1): a net total below the threshold reports mov.met=false from the cart
  // AND the checkout summary computes met on the NET (post-coupon) grand total, not the gross subtotal.
  it.todo('MOV contract: a sub-threshold NET total reports mov.met=false on both cart and checkout summary');
  // Step 4 — the pay-gate contract (AKT-CKGATE): the checkout summary exposes ready + reasons so the pay
  // button gating (payGateView) matches the backend — e.g. not-ready while a courier is unchosen.
  it.todo('pay-gate contract: checkout summary ready/reasons drive the pay button, courier unchosen → not ready');
  // Step 5 — STOP. Do not place the order or launch payment here. Clean up: empty the throwaway cart so
  // the run leaves staging as it found it.
  it.todo('teardown: empty the throwaway cart (no order placed, no payment launched)');
});
