# Website V2 — Checkout / Payment findings from the new-customer E2E test (2026-12-21)

**Type:** Findings from a live end-to-end test (staging). **No code changes made; nothing deployed.**
**Environment:** `https://v2.mrtechnobaba.co.in` (Website V2 staging), Cashfree **sandbox** (`?context=sandbox`, no real money).
**Test:** full new-customer first order — fresh guest → register `9693127455` (OTP bypass `123456`) → first address → checkout → sandbox payment → backend-confirmed PAID.
**Test identity:** `9693127455` registered as a brand-new customer (the real record was reversibly *parked*), email `aktstagingtest.newcust@example.com`.
**Result:** the core journey **PASSED** — new customer, first address, backend-authoritative pricing, sandbox payment reached **backend-confirmed PAID** (order `#2275751797795872`, "Confirmed", "Total paid ₹895"), order in history, cart cleared after PAID. Three defects surfaced on the way, below.

Classification: **CONFIRMED** = reproduced + root cause in code/runtime · **OBSERVED** = reproduced, root cause inferred.

| # | Bug | Severity | Area | Status |
|---|---|---|---|---|
| F-1 | A coupon that drops net merchandise below the MOV blocks Place order, returned as HTTP **502** | **HIGH** | checkout place / MOV | CONFIRMED — not fixed |
| F-2 | A "Payment pending" order has **no way to complete/resume payment** | **HIGH** | orders / payment resume | CONFIRMED — not fixed |
| F-3 | A successful payment shows **no success screen** when PAID lands after the 15 s verify window | **MEDIUM-HIGH** | checkout payment result | CONFIRMED — not fixed |

> These are **independent of** the P1/P2/P3/P4 work in `CART_CLEAR_AND_FASTFOLLOWS_2026-12-20.md` and were not introduced by it. F-3 is adjacent to the P1 payment-result area.

---

## F-1 — Coupon can push a qualifying order below MOV; Place order then fails as HTTP 502 (HIGH)

### Reproduction
1. Add 4 × Relife T2 tweezer → subtotal **₹796** (well above the ₹699 MOV). Cart and coupon UI both treat the order as qualifying (coupon offered as *"Min order ₹500 · met"*).
2. Apply coupon **AKTTRFLAG** (−₹100) → checkout total ₹895 (incl. delivery), net merchandise **₹696**.
3. Click **Place order** → fails with *"You need to purchase more item due to purchase item minimum order value is ₹699."*
4. Remove the coupon (net merchandise back to ₹796) → Place order succeeds immediately.

### Confirmed by the network log (single-variable)
- `POST /api/checkout/place` with coupon (net ₹696) → **HTTP 502** + the MOV message.
- `POST /api/checkout/place` coupon removed (net ₹796) → **HTTP 200** → Cashfree screen.

### Root cause (two distinct problems)
1. **MOV basis is inconsistent between the BFF and the backend.** The BFF's own MOV guard computes on the **gross** subtotal and passes — `app/api/checkout/place/route.ts:82-83` (`if (totals.minimumOrder && !totals.minimumOrder.met) → 409 below_mov`); with ₹796 gross, `met` is true. The order is then sent to the shared backend (`react-api`), which re-checks MOV on the **post-coupon net** (₹696 < ₹699) and rejects. So the basket passes every pre-place gate (cart "min met", coupon "min met", BFF `below_mov`) and is only rejected at the backend — the customer is blocked at the final click with a "buy more items" message despite ₹796 of goods. Whichever basis is intended (gross or net), the cart/coupon UI, the BFF guard and the backend must agree.
2. **A business-validation failure is surfaced as HTTP 502 (Bad Gateway).** The backend's below-MOV rejection is caught at `app/api/checkout/place/route.ts:186-189` (or wrapped as `CheckoutUnavailableError`, `:187`) and returned as **502** with the backend's raw message — rather than the clean **409 `below_mov`** the BFF already defines for its own check (`:83`). 502 reads as an outage, breaks retry/monitoring semantics, and is the wrong status for a validation case.

### Impact
Real revenue risk: any coupon whose discount crosses the MOV threshold silently blocks checkout at the final click, and the failure looks like a server outage. Likely to cause abandonment and false "site is down" reports.

### Suggested direction (NOT implemented)
- Decide whether MOV is gross or net, then make the cart indicator, coupon eligibility, the BFF guard (`route.ts:82`) and the backend agree on that basis — so a sub-MOV basket is caught (or prevented) **before** Place order, with a clear message.
- Map the backend's below-MOV rejection to the existing **409 `below_mov`** path instead of the 502 catch-all.

---

## F-2 — A "Payment pending" order has no way to complete payment (HIGH)

### Reproduction
1. Place an order; let the Cashfree payment **session time out** (the sandbox session lives only a few minutes).
2. The order is created and shows in history as **"Payment pending"** (order `#2275751797795023`, *"nothing has been charged yet"*).
3. Open the order detail (`/account/orders/<id>`) → there is **no "Pay now" / "Complete payment" / resume** action — only **"Buy again"**, which starts a brand-new order.

### Root cause
The order-detail and order-list pages render no resume-payment affordance for an ACTIVE/unpaid order. V2's own checkout engine *does* support resuming the same order's session in-session (`app/checkout/page.tsx` `continuePayment()` / "Continue payment"), but once the customer has left checkout there is no entry point back into it for an existing pending order. The only path forward re-places a new order.

### Impact
A customer whose payment session times out **cannot pay the order they already created** — they must re-order, leaving orphaned "Payment pending" orders (this test produced exactly that: `#…5023` pending + `#…5872` paid, same basket). Lost conversions + duplicate-order / data-hygiene noise, and it compounds F-3 (the orphaned pending order is what the customer is shown after a slow-confirming success).

### Suggested direction (NOT implemented)
Add a **"Complete payment"** action on an ACTIVE/pending order (detail + list) that re-enters checkout and re-opens/mints a session for that same order ref (no new order), mirroring the in-session `continuePayment()` contract and the New App's "Continue payment".

---

## F-3 — A successful payment shows no success screen when PAID lands after the 15 s verify window (MEDIUM-HIGH)

### Reproduction
1. Complete a sandbox payment (card `4706 1312 1121 2123` → Success).
2. The modal closes; **no success/receipt screen** appears. Checking orders shows the paid order as **"Confirmed"** (`#2275751797795872`, "Total paid ₹895") — but the customer never saw a confirmation.

### Root cause (code-confirmed)
- `lib/payment-flow.ts:19` — `VERIFY_WINDOW_MS = 15_000`. After the modal closes, `app/checkout/page.tsx` `runPayment()` (`:371`) polls `/api/payment/status` for **at most 15 s** (`pollOrderOutcome`). If the backend has not flipped the order to PAID within that window, the poll returns `ACTIVE` and the page shows the **"processing"** screen — by design it never asserts failure, but it also does not show success. The sandbox PAID confirmation landed **after** the window; the order settled to PAID seconds later.
- The automatic late-PAID re-read (`checkLatePaid`, AKT-LATEPAID, `app/checkout/page.tsx:458-475`) only runs while resting on the **EXPIRED** screen (`if (... current.outcome !== 'EXPIRED') return;` at `:460`). The **ACTIVE / "processing"** screen is **not** auto-upgraded — it relies on a **tab-refocus** re-check (`:487+`) or a manual **Re-check** button. A customer who navigates away before refocusing never sees the flip to success.

### Impact
On a slightly slow confirmation (more likely on staging; possible in production), a customer who genuinely paid is shown "processing" → no receipt, and — if they go looking — an orphaned *unpaid* order (F-2's `#…5023`, screaming *"nothing charged"*). High risk of a confused **double payment** or a support ticket. The paid order itself is correct in the backend.

### Suggested direction (NOT implemented)
- Extend the late-PAID re-read to also run on the **ACTIVE / "processing"** screen (not just EXPIRED), bounded/deduped as `checkLatePaid` already is, so a slightly-late PAID auto-promotes to the success screen.
- And/or lengthen `VERIFY_WINDOW_MS` for the common slow-confirm case.
- Ensure any "View your order" CTA from the result screen points at the **just-paid** order ref (not a stale/other order).

---

## Scope / safety
- No code was changed and nothing was deployed for this write-up — findings only.
- All testing was on **staging** against the **Cashfree sandbox**; no production data, jobs, or real payments were touched.
- Test artifacts on staging (new customer, address, paid order `#…5872`, orphaned pending `#…5023`) are cleaned up by the parking scripts (`free-again.sql` / `restore.sql`) and the backend's unpaid-order sweeper.
