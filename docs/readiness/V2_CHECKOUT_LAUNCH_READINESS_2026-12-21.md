# Website V2 — Checkout/Payment launch readiness (2026-12-21)

Consolidated readiness for the four findings from the new-customer E2E test
(`docs/incidents/V2_CHECKOUT_PAYMENT_FINDINGS_2026-12-21.md`). Covers root cause, files, fix, tests and
the PR/branch/SHA for each, plus what is **not** yet verified.

> **Nothing here is merged or deployed.** Staging deploy and any real payment are the owner's to authorize.
> A test that was not executed is recorded as **BLOCKED**, not PASS.

## Classification & status

| # | Finding | Class | Status | PR / branch |
|---|---|---|---|---|
| **F-1** | Coupon drops net below MOV → Place Order rejected (as HTTP 502) | **MUST-FIX** | ✅ **Fixed** (code + unit tests) | [#56](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/56) · `fix/coupon-mov-consistency` |
| **F-2** | "Payment pending" order has no resume-payment path | **DEFERRED** (post-launch) | ✅ **Verified safe** (no fix built, by instruction) | — |
| **F-3** | PAID after the 15 s verify window → no success screen | **MUST-FIX** | ✅ **Fixed** (code + unit tests) | [#55](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/55) · `fix/f3-late-paid-success` (stacked on #52) |
| **P1** | Clear the cart only after backend-confirmed PAID | **VERIFY** | ✅ **Verified** (+ F-3 extends it) | [#52](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/52) · `fix/cart-clear-on-paid` |

**Launch gate:** F-1 ✅, F-3 ✅, P1 ✅ at the **unit/code** level. **Not launch-ready until** the new F-1/F-3
code is exercised on staging with a real backend-confirmed payment — that browser E2E is **BLOCKED** on a
staging deploy (owner) + a human payment step, and must pass before launch.

---

## F-1 — Coupon × MOV inconsistency → 502 (MUST-FIX)  ✅ fixed

**Decision taken (owner):** MOV is **NET / post-coupon** — mirror the live `react-api` authority; no backend change.

**Root cause.** MOV is enforced in one place only: `react-api` `submitcheckout` compares the NET `grand_total`
(goods + GST − coupon, shipping excluded) against `akt_global_tbl.mov` (₹699) — so ₹796 − ₹100 = ₹696 is
rejected. A dormant/disabled `storefront_v2` module documents a GROSS rule but is not in V2's path. V2's three
MOV checkpoints were dead (the backend emits no `mov` fields): the cart defaulted to "met", checkout
`totals.minimumOrder` was `null`, the pre-place guard never fired. The 502 came from `checkout-api.ts` throwing
`CheckoutUnavailableError` for every `{status:false}` (the API is HTTP-200-always), mapped to 502 by the place route.

**Files / fix.**
- `lib/checkout-api.ts` — `call()` returns `httpOk`; new `CheckoutRejectedError` for a well-formed 2xx
  `{status:false}` submit reply (vs `CheckoutUnavailableError` for a non-2xx body / transport failure).
  `viewCheckout` derives `minimumOrder` from the net `grand_total` vs the threshold when the backend omits `mov`.
- `app/api/checkout/place/route.ts` — `CheckoutRejectedError` → MOV wording = `below_mov`/**409**, else `checkout_rejected`/**422**; upstream failures stay 502.
- `lib/config.ts` — `minOrderValueInr` (default 699, env `MIN_ORDER_VALUE_INR`) mirroring `akt_global_tbl.mov`; backend `mov` fields win when present; `0` disables.
- `lib/shared-cart.ts` — cart indicator computes `mov` on the same net basis + threshold.
- Already-wired downstream (no change): `summary/route.ts:106` pushes `below_mov` + `ready:false`; the pre-place guard at `place/route.ts:82` now fires; the cart page shows "Add ₹X more" and disables Proceed; the coupon stays removable (no trap).

**Tests (the four mandated cases, cart + checkout).** `viewCheckout` & `sharedCart.get`: (1) ₹796 no coupon → met;
(2) ₹796 + ₹100 coupon → net ₹696 not met (shortfall ₹3); (3) ₹500 → not met (₹199); (4) backend `mov` fields win.
Plus the 4xx/502 classification tests. **Full suite 763 passed / 4 skipped; typecheck clean.**

**PR/branch/SHA:** [#56](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/56) · `fix/coupon-mov-consistency` · `bb1499a` (4xx) + `1f48d73` (MOV net).

**Follow-up (durable, needs backend + deploy — out of this task):** have `react-api` emit `mov`/`mov_satisfied`/
`mov_shortfall` on cart + view-checkout so V2 drops the mirrored `minOrderValueInr` constant. Until then, keep the
constant in sync with `akt_global_tbl.mov`.

---

## F-2 — No resume-payment for a pending order (DEFERRED)  ✅ verified safe

Per instruction: **no Pay-Now button built, no new payment-resume functionality.** Verified existing behaviour
only.

- `components/account/OrderDetailView.tsx` renders **no** "Continue payment"/resume control (comment: "payment
  recovery is a later phase"). `lib/resume.ts` (`resumeEligibility`) is a fully-tested fail-closed gate but is
  **not yet fed** by a live V2 order (`mapOrderDetail` doesn't read the resume fields) — a Phase-C enhancement.
- **Duplicate-order safety (the thing that mattered):** `app/api/checkout/place/route.ts` ties the order identity
  to the basket's `client_order_ref`; a same-basket retry reuses the ref, so the backend (AKT-APPIDEM) returns the
  **existing** order + its **original** payment session instead of minting a second order. A missing identity
  secret **rejects** placement (fail-closed), never a duplicate/stacked wallet hold. `result.alreadyPaid` returns
  PAID without re-charging.

**Verdict:** continuation within a checkout session is safe (no duplicate orders / stacked attempts); a resume-
from-Orders flow is a post-launch enhancement, not a launch blocker. **No PR.**

---

## F-3 — Late PAID shows no success screen (MUST-FIX)  ✅ fixed

**Root cause.** The result screen re-checked for a late backend-confirmed PAID only on the EXPIRED screen and on
tab-return. A PAID landing **after** the 15 s verify window (`VERIFY_WINDOW_MS`) while the customer sat on the
"processing" (ACTIVE/UNKNOWN) screen was never auto-detected — no timer-driven watch.

**Files / fix.**
- `lib/payment-flow.ts` — `isAwaitingLatePaid(phase, outcome)` (pure predicate) + `watchForLatePaid(orderId, opts)`:
  bounded, backing-off (`LATE_PAID_BACKOFF_MS` ≈ 7 reads / 84 s, capped by `LATE_PAID_WATCH_MS`), **upgrade-only**
  (resolves only on backend PAID; EXPIRED is a watched state, not a stop; read-only, never mutates/terminates).
- `app/checkout/page.tsx` — a background effect runs the watch while `isAwaitingLatePaid`, and on PAID promotes
  `pay` to `{phase:'result', outcome:'PAID'}` — which also fires the P1 clear-on-paid effect. Stale-guarded +
  aborted on unmount/state change; `confirmedPaid` stays unset so `PurchaseTracker` re-verifies independently.
- `components/checkout/PaymentResult.tsx` — `PaidScreen`'s primary action → `/account/orders/<ctx.orderId>`
  ("View order"), always the order just confirmed PAID.

**Safeguards.** Backend-confirmed PAID is the only success authority; success is never shown from an SDK callback;
timeout/USER_DROPPED/pending are never a confirmed failure; bounded polling + cleanup; no second order/payment.

**Tests.** +20 vitest cases (predicate states; PAID within window; late PAID after ACTIVE reads; stays-ACTIVE
bounded; keeps watching through EXPIRED; non-PAID terminal never promotes; abort; hard window cap; onTick).
**Suite 769 passed / 4 skipped on that branch; typecheck clean.**

**PR/branch/SHA:** [#55](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/55) · `fix/f3-late-paid-success`
(stacked on #52) · `292ba04`. **Review/merge #52 first.**

---

## P1 — Clear the cart only after confirmed PAID (VERIFY)  ✅ verified

`shouldClearCart(phase, outcome) = phase==='result' && outcome==='PAID'` gates an **at-most-once** effect
(`cartClearedRef`) that calls `clearCart()`. `clear()` does `setItems([])` **synchronously** (the client
badge/drawer empty immediately — this is the real client-side clear, not a server-round-trip artifact) then fires
`/api/cart/clear` fire-and-forget. Never clears on pending/failed/unresolved (ACTIVE/UNKNOWN/EXPIRED/TERMINATED).
No payment attempt in the clear path. **F-3 extends P1:** its late-PAID promotion reaches `{result, PAID}`, which
triggers the same clear effect, so a late PAID now also clears the cart (previously impossible on the processing
screen).

**PR/branch:** [#52](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/52) · `fix/cart-clear-on-paid`.

---

## What is BLOCKED (must pass before declaring launch-ready)

1. **Staging browser E2E of the new F-1 + F-3 code** — needs a staging deploy (owner) + a human payment step
   (the full-payment exception does not apply to the hosted staging host). Specifically:
   - F-1: cart ₹796 + ₹100 coupon → cart/checkout both show "below minimum" and block Pay **before** Place Order; backend rejection, if reached, is a 4xx with the real message (never 502).
   - F-3: a sandbox payment confirmed PAID **after** ~15 s auto-transitions the processing screen to success with a "View order" link to the paid order.
2. These are **not executed** here and are therefore **BLOCKED**, not PASS.
