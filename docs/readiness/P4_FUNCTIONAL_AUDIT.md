# P4 — AKT Website V2: Functional Audit (live staging)

**Phase:** P4 — walk each primary journey on the running site against the P3 traceability matrix; confirm the mapped contracts actually hold; resolve P3-1 (MOV).
**Date:** 2026-12-20.
**Environment:** `https://v2.mrtechnobaba.co.in` (Website V2 staging; backend react-api = `mrtechnobaba.co.in`). Built-in browser, test account `satendra` / `9693127455`.
**Method:** read-only functional verification. Browsing, guest-cart add, sign-in, address/delivery selection, coupon apply and reading the site's own API responses are all within the standing test-account allowances. **No order was placed** (stopped at the live "Place order" gate); no production touched.

---

## Headline

**Every mapped contract exercised on the live site held.** The journey browse → PDP → cart → sign-in → checkout → delivery → pay-gate behaves exactly as the P3 matrix predicts, and **P3-1 (MOV) is resolved as parity, not a divergence**. No functional defect was found. Two paths could not be driven to completion by design (real payment-to-PAID, and a real resume cycle) and are carried as the known P3-3 limitation.

---

## Journey results

### 1. Browse → PDP ✅
- Home SSRs the category grid; `/product-category/multimeters` renders breadcrumbs, a subcategory rail, brand/stock facets, sort, pagination. Guest auth-probe 401s are expected (`session.test.ts` no-token → guest).
- Product grid: in-stock items expose "Add to cart"; **out-of-stock items show only wishlist, no add** — the `ProductCard` OOS rule, live.
- PDP (`unity-dt830d-multimeter`): 6-photo gallery, SKU, **₹139 / MRP ₹300 / 54% off / Save ₹161 / "Inclusive of all taxes"**, spec table, quantity stepper. Matches the New App PDP contract (sale price + struck MRP + save).

### 2. Cart (guest) ✅
- Add-to-cart from PDP: button → "Added to cart ✓", header count 0→1, total ₹139. Guest device cart works with no sign-in.
- Live `/api/cart` payload is server-authoritative paise throughout: `totals{ goods 13900, taxable 11780, gst 2120, grand 13900, shipping 0, coupon 0 }`, per-item `unit_paise/line_total_paise/line_gst_paise/available/jump_value/min_order/max_order`. Website **never recomputes money** — confirmed.

### 3. MOV (P3-1) — **RESOLVED: parity, backend-published, fail-open** ✅
- Guest cart ₹139 → `mov:{ met:false, required_paise:69900, shortfall_paise:56000 }`; authed cart ₹1,312 → `mov:{ met:true, required_paise:69900, shortfall_paise:0 }`. Bidirectional ₹699 gate.
- **Source confirmed in code, not a website constant:** `checkout-api.ts:154,169` sets `minimumOrder` to `null` unless the backend sends `d.mov`; `shared-cart.ts:203-208` — *"MOV only arrives with the backend flag `app_cart_meta`. Absent → permissive (do NOT block)."* So the website mirrors the backend's MOV and **fails open when absent**, exactly satisfying the New App contract ("no minimum-order rule unless the backend publishes one"). The ₹699 gate is the backend's own. **P3-1 closed.**

### 4. Sign-in (OTP) ✅
- Dialog is a proper `role=dialog` with a labelled phone field; OTP step shows **6 labelled digit cells**, a **60s resend cooldown**, "Change number", auto-submit on completion. Matches `OtpInput.dom.test.tsx` + the L2 60s-cooldown contract. Signed in as `satendra`.

### 5. Authenticated checkout summary ✅ (one call validated a cluster)
Live `/api/checkout/summary` for the ₹1,312 cart:
- **Readiness gating / `reasons[]`:** `ready:false, reasons:["no_address"]` — MOV met + stock OK, so the only blocker is address. Exactly `routes.test.ts:303`.
- **Grand-total composition:** item lines 17800+99500+13900 = `subtotal_paise 131200 = grand_paise`; `tax_paise 20014`; shipping excluded (no delivery chosen). Items = Σ lines, GST inclusive.
- **Wallet hold-aware:** `available 100000, enabled:false, held 0, online 131200, outstanding:false` — `checkout-gate` displayPricing contract.
- **GST:** empty `{company:"",number:"",valid:true}` — optional GST valid-when-empty.

### 6. Coupon below-minimum refusal ✅
- Apply `D2MINHIGH` (min ₹5,999) to the ₹1,312 cart → `{code:"coupon_rejected", ok:false, message:"…Shop ₹ 4687 more to avail this discount."}`. Shortfall ₹4,687 = 5,999 − 1,312, **server wording verbatim**, nothing applied. Matches `couponBasis` "refuses when min > basis, names real shortfall".
- *(The below-minimum **drop + removable chip** — AKT-CPNDROP, the fix shipped this session — was validated end-to-end earlier in this session on desktop staging; it requires the hard-to-reach ≥₹5,999 reserved state, so it was not re-driven here.)*

### 7. Checkout → delivery → pay gate ✅
- `/checkout` auto-applies the **default address** (satendra, …247001). Price panel: **Taxable ₹1,111.86 + GST(18%) ₹200.14 = ₹1,312**; Delivery blank with *"Delivery charge is added once you choose a courier"*; CTA **"Select delivery option"** (pay gate blocked on `needsDelivery`). Wallet toggle present ("₹1,000 available").
- Delivery sheet: "Borzo Shipping Service ₹99", **nothing pre-selected** (`DeliverySheet` parity). Choosing it: Delivery ₹99 folds in → **Total ₹1,312 → ₹1,411**, sheet closes, and the CTA flips to **"Place order"** (`canPay = ready && deliveryChosen`). CHOSEN-path shipping composition + pay-gate logic confirmed live. **Stopped here — order not placed.**

---

## Findings

| ID | Sev | Finding | Note / action |
|---|---|---|---|
| **P3-1** | **Closed** | MOV is backend-published and fail-open — parity, not a website-invented rule. | Resolved this phase; remove from the open-risk list. |
| **P4-1** | **LOW / INFO** | `/api/checkout/summary` reports `reasons:["no_address"]` until an address is explicitly selected into the checkout session, even when the account has a default; the `/checkout` **page** auto-applies the default and becomes ready. | Harmless — the UI resolves it and the pay gate correctly opens. Only relevant if a non-UI consumer reads `summary` expecting the default to be pre-applied. No change needed; documented. |
| **P4-2** | **LOW (carried = P3-3)** | Real **payment-to-PAID** and a real **resume cycle** were not driven (both need a placed order / Cashfree sandbox, out of scope for a read-only audit). | Validated by code + UI affordance only (pay gate opens; `PaymentResult` "Continue the same order"). P8 must drive these manually on staging. |

No correctness defect was observed in any journey.

---

## Exit criterion & next phase

**P4 exit criterion — met:** each primary journey was walked on the live site and matched its mapped P3 contract; the one open parity question (MOV) is resolved. The site's money is server-authoritative end-to-end, readiness gating and the pay gate behave per contract, and coupon/wallet/delivery/address all hold.

**Next (P5):** UI / interaction audit — the shared `Sheet`/`Dialog` a11y (focus-trap, Esc, inert-when-closed), modal consistency, keyboard navigation of the sign-in / delivery / address / coupon sheets, and the verification-screen UX (the P3-4 seal/countdown parity), building toward P6 responsive validation at 320–1920.
