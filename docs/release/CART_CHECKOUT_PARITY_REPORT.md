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

---

## Round 2 — parity gaps found in owner testing (2026-12-09)

Testing the RC against the New App surfaced four behaviour gaps. Each was traced to the New App
source and fixed to match. Commit `63ec188`; all money stays server-authoritative, no
payment/order/wallet/coupon-accounting change. tsc clean; 504 tests (5 new).

| # | Gap (website RC) | New App behaviour | Fix |
|---|------------------|-------------------|-----|
| 1 | Delivery courier was **auto-selected** (server default), so no "Select delivery option" step appeared — even with a single courier. | `DeliveryOptions`: **nothing pre-selected**; Pay reads "Select delivery option" (disabled) until the customer picks. | Removed the auto-select; the radio stays unchosen; Pay is gated + relabelled; the block tints and prompts "Select a delivery option to continue." |
| 2 | Clearing the **Agent Name** meant reopening the picker and choosing "No one". | `AKT-AGENTCLEAR`: a one-tap inline **×** beside the row. | Added the inline × clear beside the selected agent. |
| 3 | **Coupons** showed only a bare "Have a coupon code?" entry. | `AKT-CPNOFFER`/`AKT-CPNPEEK`: a **named best-offer card** — "Save ₹X with CODE" + APPLY, or "Shop ₹X more to apply" + LOCKED — loaded proactively. | Fetch eligible coupons on checkout entry; render the named best-offer card (qualifying → APPLY, locked → shortfall + LOCKED) above "View all coupons". |
| 4 | Cart had only a one-line "Add ₹X more to reach the minimum" text. | `AKT-CARTREWARD`: a **RewardsTrack progress bar** carrying BOTH the ₹699 order minimum and the nearest coupon, with "Add ₹X more to place your order" and a "you're here" marker. | New `components/cart/RewardsTrack.tsx` rendered above the cart lines; proceed buttons read "Add ₹X more" below MOV. |

The `bestOffer` rule is shared in `lib/coupon-offer.ts` (one rule for cart + checkout, unit-tested) so
the two surfaces can never name different offers.

**Coupon "not working" note:** the apply/remove wiring (`/api/cart/coupon`, `/api/coupons`) is intact
in code; the parity gap was the missing named-offer UI. Apply/remove is re-verified on staging as part
of this round.

---

## Round 3 — desktop two-column checkout layout (2026-12-09)

**Owner finding:** the desktop `/checkout` used one narrow ~560px (`max-w-xl`) centred column,
leaving large empty gutters on a wide monitor. Approved fix: a responsive two-column desktop layout
mirroring the New App mockup, with **mobile left byte-identical**.

**Implementation** (`app/checkout/page.tsx`, presentation only — no payment/order/wallet/coupon change):
- Each section is now defined once as a shared element (`addressBlock`, `deliveryBlock`, `gstBlock`,
  `billingBlock`, `agentBlock`, `couponsCard`, `priceCard`, `itemsCard`, `inlinePayCard`,
  `desktopSummary`) and arranged two ways — one source of truth, so the layouts can't drift.
- **Below `xl` (<1280px):** the existing single-column tree, unchanged — same grouping (address +
  billing + delivery in one card; GST + agent in another), same order, same mobile fixed pay bar and
  tablet inline pay card. Mobile (320–430) and tablet (768/1024) render exactly as approved.
- **`xl`+ (≥1280px):** a `grid-cols-[minmax(0,1fr)_22rem]` two-column grid — sections on the left in
  the mockup order (address, delivery, GST, billing, agent, coupons, items), each its own card; a
  **sticky** order summary (`top-24`) on the right with an always-expanded price breakdown (item
  subtotal, taxable value, GST %, delivery, total weight, total amount), wallet toggle, secure note
  and Place-order CTA. Container cap `xl:max-w-7xl` (1280px) — fills a wide monitor without
  over-stretching cards.
- All totals/weights come from the existing server summary; the `GST (18%)` label is derived from the
  actual taxable/tax figures, not hard-coded.

**Verified live (dev-login build, staging backend) at:** 375 (mobile — unchanged, grouped, fixed bar),
768 (tablet — single column), 1280 / 1440 / 1920 (desktop — two-column, sticky summary holds on
scroll, no horizontal overflow, cards not stretched). Delivery-gate, agent clear and coupon card all
still function in the desktop column. `tsc` clean, 504 tests pass.
