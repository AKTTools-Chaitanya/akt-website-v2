# AKT website_v2 — New App Cart & Checkout parity report

**Release candidate:** `sha-9f41186` (branch `fix/g3-rc3-scroll-modal`), live on staging
(https://v2.mrtechnobaba.co.in, backend https://mrtechnobaba.co.in). **Production is NOT
authorised — staging only.**

**Reference:** the New App (`nextGenApp`) cart (`src/features/cart/CartScreen.tsx`) and checkout
(`src/features/checkout/ReviewScreen.tsx`) as the design + functional source of truth.

**Invariant held across all six phases:** no change to Cashfree integration, backend PAID authority,
payment verification, order lifecycle, wallet accounting, coupon reservation/consumption, stock
reservation, retry/resume, or refund/cancellation. The UI creates no new payment or order-state
transitions. No PHP/backend endpoints added — every figure comes from the existing shared "react-api"
through the BFF. All money (prices, GST, discount, shipping, wallet, totals) stays server-authoritative.

---

## Feature parity: New App vs website_v2

| Area | New App behaviour | website_v2 (this RC) | Status |
|------|-------------------|----------------------|--------|
| Cart header | "Your cart" + items/pieces + continue shopping | Same | ✅ |
| Cart stock pills | Always-on per-line stock state | Same | ✅ |
| Cart savings | Whole-rupee savings banner from server `saving_price` | Same (`Math.round`) | ✅ |
| Cart order summary | Items / Taxable / GST / Discount / Coupon / Delivery (deferred) / Total / weight | Same | ✅ |
| Checkout IA | Grouped white cards on warm ground, hairline rules | Same ReviewScreen IA | ✅ |
| Savings band | Whole rupees | Same | ✅ |
| Delivery address card | Pin / KIND / Default / name / address / phone | Same | ✅ |
| Delivery option | Server-chosen courier + charge; chooser | Courier chooser, server re-prices via `shipping_method` | ✅ |
| Billing address | Same-as-delivery default; a different saved address, invoice-only | Same; `_ship` wire fields match legacy | ✅ |
| GST invoice | Collapsible GST company + number | Same | ✅ |
| Agent Name | Credit a caller; optional; persisted as `agent_id` | New `/api/agents` over `api-agent-lists`; same | ✅ |
| Coupons & offers | Applied + remove, code box, eligible list | Same (existing `/api/coupons`, `/api/cart/coupon`) | ✅ |
| Price details | Collapsible; "Confirmed by AKT before payment" | Same | ✅ |
| Wallet | Toggle, server-authoritative balance/hold | Moved into pay bar as toggle; accounting unchanged | ✅ |
| Pay affordance | "Payments handled by AKT's payment partner" + TO PAY + place | Same | ✅ |

---

## Functional test results

- **Typecheck:** `npx tsc --noEmit` — clean after every phase.
- **Unit:** `npx vitest run` — 48 files, **499 tests green** after every phase.
- **Money-path regression (end-to-end on staging backend, dev-login test account):** placed a real
  order → order created → Cashfree session returned → **real Cashfree sheet launched** (UPI QR / Card
  / Wallets / Net Banking). Payment deliberately NOT completed; the order was left ACTIVE/unpaid
  (safe, resumable). Proves place → session → Cashfree launch is intact after all five feature phases.
- **Repricing:** changing the delivery option re-prices server-side via `shipping_method`; the grand
  total is the server's (`grandTotal + shipping`, rounded once on the server), never computed client-side.
- **Billing:** "Same as delivery" sends nothing (server keeps `_ship` columns NULL — byte-identical to
  every prior order); a different saved address sends the six `_ship` fields and never touches the
  courier quote.
- **Agent:** roster loads (~84 agents), selection persists to submit as `agent_id`, "No one" clears it.
- **Responsive:** verified at 375px (fixed mobile pay bar) and 1280px (centered single-column, inline
  pay card, no fixed-bar overlap).

---

## Remaining gaps / notes (not blockers)

1. **Single courier on staging.** The staging Shiprocket config returns one courier (Borzo ₹99) for
   every pincode tested, so the multi-option chooser is exercised live with a single option. The UI
   renders N options uniformly; multi-courier is unverifiable until staging returns more than one.
2. **Payment not completed in test.** The regression intentionally stops at the Cashfree sheet (no
   real money moved). The post-payment verdict/verify leg is unchanged code, covered by the existing
   test suite, but was not driven to PAID in this live run.
3. **Agent attribution display.** The customer can credit or clear an agent; the backend owns how that
   attribution is surfaced in admin/invoices (unchanged).

---

## Phases, commits, images

| Phase | Scope | Commit | Image |
|------|-------|--------|-------|
| 1 | Cart visual parity | `bed4151` | `sha-bed4151` |
| 2 | Checkout visual parity | `a5caf7a` | `sha-a5caf7a` |
| 3 | Delivery/courier chooser + repricing | `d61827a` | `sha-d61827a` |
| 4 | Billing address | `1d5e59b` | `sha-1d5e59b` |
| 5 | Agent name + persistence | `9f41186` | `sha-9f41186` |
| 6 | E2E regression + RC + report | `9f41186` | `sha-9f41186` |

Full per-phase narrative: [CART_CHECKOUT_PARITY_LOG.md](./CART_CHECKOUT_PARITY_LOG.md).
