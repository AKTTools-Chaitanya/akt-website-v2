# Website V2 — Full Emulator Pass on Staging (2026-12-21)

**Target:** `https://v2.mrtechnobaba.co.in` (Website V2 staging, Next.js)
**Deploy under test:** `aktv2-web` image `sha-2051bbd` (branch `staging/parity-59-60`) — the AddressForm phantom-submit fix, on top of the two-step add-address + Explore→search fixes.
**Device:** Android emulator `akt_a16` (1080×2400 @ 420dpi), Chrome.
**Account:** test customer `9693127455` (OTP backdoor `123456`), parked as "Test" / `testparked@gmail.com`.
**Scope:** every customer-facing flow **up to the payment boundary**. Actual payment submission, UPI-back round-trip, and wallet funding are the owner's steps (I am barred from entering payment details) and were **not** performed.

---

## Result: PASS

Every flow exercised worked correctly. No crashes, no broken layouts, no clipped sheets, no money-math errors. Two **minor cosmetic** findings (below), neither blocking.

---

## Verified flows

### Fixes being validated
- **Add-address P1 (keyboard trap):** two-step sheet, Save CTA docked above the keyboard — reachable. ✅
- **Premature-error fix (`2051bbd`):** step 2 opens clean, no red errors before input (the phantom form-submit from button-type mutation is gone). ✅
- **Explore → search:** bottom-nav Explore opens the **search** surface (not Categories) on device. ✅

### Account & post-purchase
- **Account hub** — profile, My orders, Order again, My addresses, Wallet, My wishlist, Help & Support, Log out, Delete account all present. ✅
- **Orders list / order detail** — pending order renders; "Nothing has been charged yet" notice; payment summary math correct (849 −100 +99 = 848, GST ₹129); progress tracker. ✅
- **Wallet** — ₹0 balance, empty-history state, "Add money" CTA renders (not funded — payment step). ✅
- **Help & Support** — Track an order / Get support / My support requests render (no request submitted). ✅
- **My Addresses** — edit (area added, persisted), delete (confirm-gated, cancel = no loss), add 2nd address, **set-as-default** (badge moved, exactly one default enforced). ✅

### Discovery (PR-2 core)
- **Categories tab** — Categories/Brands tabbed grid of category tiles. ✅
- **Category listing** — left **SubcategoryRail** (All + subcategories with thumbnails), filter chips at top (**D-03 fix — products no longer pushed down**), 2-col grid with discount badges. ✅
- **Subcategory drill-down** — selecting "SMD Rework Stations" narrowed 1,000+→77 products, **rescoped facet counts** (Relife 18 / Quick 17), grid updated to genuine SMD items. ✅
- **Search typeahead** — live product suggestions with thumbnails + category. ✅
- **SRP + FilterSheet** — mobile filter chips, bottom-sheet with brand/category facets + counts, Apply narrowed to the selected brand with active-filter chip. ✅
- **PDP** — 3-level breadcrumb, 6-image gallery, price-per-piece, sticky Add-to-cart → inline qty stepper, cart badge increments. ✅

### Cart
- **Qty ± / remove / coupon remove+reapply** — live total recalc, all math correct; **RewardsTrack** tiers ("₹100 off is yours — AKTTRFLAG", 2 more at ₹2,000·₹5,999); **low-stock** ("Only 5 left") and **out-of-stock** ("Sold out", no Add) badges. ✅

### Checkout (up to payment)
- **Delivery address** — uses the new default; **set-default propagated** to checkout. ✅
- **Billing address** — "Change" opens a proper bottom-sheet (scrim + radios: Same-as-delivery / saved address / Add new). ✅
- **GST invoice** — expands to Company name + GSTIN(15) + "Save for next time". ✅
- **Agent Name** — "Choose" reveals the full agent radio list (No one / Ekta / OCCR-old / Priya / Varsha / Mouli Kapoor / Anuj Yadav / Aashi / …). ✅
- **Delivery option** — Borzo ₹99 sheet; coupon −₹100 applied. ✅
- **Cashfree handoff** (prior) — payment page loads with correct amount and methods. **Stopped at payment.** ✅
- **Cashfree-back / abandon reconcile** (prior) — graceful "Order closed", no crash. ✅

### Auth
- **Login / OTP** — log out → "You're not signed in" → Sign in → phone → **Send OTP** (test-number backdoor, no real SMS) → OTP sheet (6-box, SMS-autofill hint, resend countdown) renders **above the keyboard (D-02 clip fix)** → OTP `123456` auto-verified → logged back in → **cart restored**. ✅

---

## Findings (minor, cosmetic — non-blocking)

1. **Order-detail address double-comma.** The order-detail delivery address renders a double comma when the second area line is empty (e.g. `Sunrise Apartments, , Vaishali`). Confirmed **order-detail-specific** — cart, checkout, billing sheet, and address cards all format cleanly. Fix: filter empty segments before the `join(', ')` in the order-detail address formatter.
2. **No "Complete payment" CTA on a pending-order detail.** A payment-pending order's detail page has no direct pay-again button; the customer must re-enter via cart/orders. Consider adding a "Complete payment" action on pending orders.

---

## Not performed (owner's steps / barred)
- Actual payment submission (Cashfree sandbox) — **barred** (no card/UPI entry).
- UPI-back success round-trip — requires a real payment.
- Wallet top-up + debit-at-checkout — requires a real payment.
- Empty-cart state — intentionally **not** triggered to preserve the owner's 1-item cart for their own validation; the remove mechanism itself is verified.

## Test artifacts left on staging (test account)
- Cart: 1 × Liulon LL-ET14 with AKTTRFLAG applied (₹749).
- Saved addresses: Raul / Delhi (default), Test / Vaishali.
- 1 earlier unpaid order (#2275761797867903) — swept by the standing cron.

## Next step
Owner to run their own validation + the **payment E2E** (Cashfree sandbox submit, UPI-back, wallet) on staging. The production decision is gated on that. The two cosmetic findings can be parked for an OTA/next-deploy batch — neither blocks the payment-path validation.
