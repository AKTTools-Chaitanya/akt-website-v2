# AKT website_v2 — New App Cart & Checkout parity log

Branch: `fix/g3-rc3-scroll-modal`. Staging: https://v2.mrtechnobaba.co.in (backend
https://mrtechnobaba.co.in). **Production is NOT authorised — staging only.**

Design + functional reference: the New App (`nextGenApp`) cart (`src/features/cart/CartScreen.tsx`)
and checkout (`src/features/checkout/ReviewScreen.tsx` + parts). No New App, Cashfree, payment-
verification, PAID-authority, order-lifecycle, wallet-accounting, coupon-reservation, stock-
reservation, retry/resume or refund/cancellation behaviour is changed. The UI creates no new
payment or order-state transitions. No PHP/backend changes — all data comes from the existing
shared "react-api" through the BFF.

| Phase | Scope | Commit | Image | Status |
|------|-------|--------|-------|--------|
| 1 | Cart visual parity | `bed4151` | `sha-bed4151` | ✅ deployed + verified |
| 2 | Checkout visual parity | `a5caf7a` | `sha-a5caf7a` | ✅ deployed + verified |
| 3 | Delivery/courier chooser + repricing | — | — | ⏳ in progress |
| 4 | Billing address | — | — | ⬜ |
| 5 | Agent name + persistence | — | — | ⬜ |
| 6 | E2E regression + RC + report | — | — | ⬜ |

## Phase 1 — Cart visual parity (`bed4151` / `sha-bed4151`)
Header "Your cart" + "N items · N pieces" + Continue shopping; confirm banner; always-on per-line
stock pills; savings banner from the server's `saving_price` (whole rupees); Order summary (Items /
Taxable value / GST / Discount / Coupon discount / Delivery "Calculated at checkout" / Total /
weight); wallet hint when the server returns a balance. Server stays authoritative for every figure.
Verified live on staging (cart with 4 items: savings ₹4,876, Items ₹5,424, Total ₹5,424).

## Phase 2 — Checkout visual parity (`a5caf7a` / `sha-a5caf7a`)
Checkout rebuilt to the New App ReviewScreen IA: savings band (whole rupees); grouped white cards on
a warm ground with hairline rules — Delivery address (pin / KIND / Default / name / address / phone),
Delivery (server's chosen courier + charge), GST invoice (collapsible), Coupons & offers (applied +
REMOVE, code box + eligible list via the existing routes), Price details ("Confirmed by AKT before
payment"), Items; wallet moved into the pay bar as a toggle; "Payments are handled by AKT's payment
partner". Fixed a latent bug: the REASON map was keyed on codes the summary never emits, so a blocked
checkout showed no reason. All payment/placement logic unchanged. 499 tests green; typecheck clean.
Verified end-to-end locally against the staging backend (dev-login account): savings ₹54,390, price
breakup reconciles (Taxable ₹49,807.63 + GST ₹8,965.37 = Items ₹58,773; −₹100 coupon + ₹99 delivery
= ₹58,772), coupon D2MINHIGH applied. Staging HTTP 200 on `sha-a5caf7a`.
