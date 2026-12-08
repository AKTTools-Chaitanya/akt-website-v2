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
| 3 | Delivery/courier chooser + repricing | `d61827a` | `sha-d61827a` | ✅ deployed + verified |
| 4 | Billing address | `1d5e59b` | `sha-1d5e59b` | ✅ deployed + verified |
| 5 | Agent name + persistence | `9f41186` | `sha-9f41186` | ✅ deployed + verified |
| 6 | E2E regression + RC + report | `9f41186` | `sha-9f41186` | ✅ RC live; report below |

**Release candidate: `sha-9f41186`** (branch `fix/g3-rc3-scroll-modal`), live on staging. See the
consolidated report: [CART_CHECKOUT_PARITY_REPORT.md](./CART_CHECKOUT_PARITY_REPORT.md).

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

## Phase 3 — Delivery/courier chooser + repricing (`d61827a` / `sha-d61827a`)
The Delivery block is a courier chooser. `CheckoutSummary.shipping_options[]` surfaces the courier
list the summary route already computed (api-show-courier-charges); selecting one re-prices server-
side via the existing `shipping_method` param (grand = grandTotal + shipping, rounded once on the
server). The selection follows the server's default pick until the customer chooses; changing the
address resets to the new default. Nothing simulated client-side. Verified: chooser renders, charge
is the server's. Note — the staging Shiprocket config returns a single courier (Borzo ₹99) for every
tested pincode, so the list is exercised live with one option; the UI renders N options uniformly.

## Phase 4 — Billing address (`1d5e59b` / `sha-1d5e59b`)
A "Billing address" card under the delivery address, defaulted to "Same as delivery" (sends nothing;
the server keeps the `_ship` columns NULL — the byte-identical no-billing behaviour every order has
had). A different SAVED address can be chosen from the address book; invoice-only, it never touches
the courier quote or charge. Wire fields match the New App legacy layer exactly: `shipping_name`,
`ship_address`, `ship_address2` (dropped when blank), `state_ship`, `city_ship`, `zipcode_bill`.
Verified on staging backend: picker, selection, "Different from delivery address" summary.

## Phase 5 — Agent Name + persistence (`9f41186` / `sha-9f41186`)
An "Agent Name" row in the invoice group credits a caller for the order. New BFF route
`GET /api/agents` over `api-agent-lists` (maps {id, agent_name} → {id, name}); the picker is lazy-
loaded, optional and never preselected, with a "No one — don't credit an agent" clear. The selection
is sent as `agent_id` at submit (backend owns attribution). Verified on staging backend: the roster
loads (~84 agents: Ekta, Priya, Varsha, Mouli Kapoor, Anuj Yadav, …), selection persists, clear works.

## Phase 6 — E2E regression + release candidate (`sha-9f41186`)
- **Automated:** `npx tsc --noEmit` clean; `npx vitest run` → 48 files, **499 tests green** after every
  phase.
- **Payment flow (money path) regression:** placed a real order on the staging backend (dev-login
  test account) end to end — the order was created, a Cashfree session was returned, and the **real
  Cashfree payment sheet launched** (UPI QR / Card / Wallets / Net Banking). Payment was NOT completed
  (order left ACTIVE/unpaid — safe, resumable). This proves the place → session → Cashfree launch path
  is fully intact after all five phases. All placement/verification/resume logic is byte-identical to
  before; the only changes are additive, optional payload fields (billing, agent) and the additive
  `shipping_options` summary field.
- **Responsive:** checkout verified at 375px (fixed mobile pay bar) and 1280px (centered single-column
  flow with an inline pay card, no fixed-bar overlap).
