# AKT — Consolidated checkout fixes (P0 back-nav · P1 coupon · P2 Cashfree UX)

**Date:** 2026-12-24 · **Branch:** `staging/parity-59-60` (PR #61, UNMERGED) · **Env:** staging + Cashfree
sandbox only · **No production. No merge. No production deploy. No DB/shared-PHP change.**

Classifications: **PASS** / **FAIL** / **BLOCKED** (needs owner-assisted real-device/UPI) /
**NOT REPRODUCED** / **INCONCLUSIVE**.

> Honesty note: nothing below is marked PASS on the customer-facing flow yet. Back-navigation PASS
> **requires** the owner's real-device S23 + real UPI journey, which only the owner can perform. Unit/type
> and in-browser evidence is reported as such and never as a substitute for that.

---

## SECTION A — BACK NAVIGATION (P0)

### Original root cause
The web had **no global back model**. Back walks the browser history, which on a deep/external entry
(WhatsApp Custom Tab, shared link, typed URL, fresh tab) is just `[landing]`, so the first Back leaves the
browser. The New App never does this: it keeps Home at the root of a single stack and builds every entry —
deep links included — as `[Home, target]`, and its `exitGuard` (`nextGenApp/src/app/navigation/exitGuard.ts`)
lets the app close **only** from Home. V2 had nothing equivalent — its only back code was
`components/MobileTopBar.tsx` `router.back()`.

### Why AKT-UPIRETURN3 was insufficient (and made it worse)
AKT-UPIRETURN3 (commit `9284a22`) armed a checkout-only **form** Back-guard that, on any armed Back, did
`window.location.assign('/cart')`. That is wrong three ways, all of which the owner's S23 recording showed:
1. It **hard-routed every Back to `/cart`** regardless of where the customer actually came from — the
   directive's "do not blindly route every Back to /cart."
2. `window.location.assign` is a **full reload** → the blank/grey flash + a re-run of the cart bootstrap.
3. The reload re-ran `init()` and amplified the **sign-in-modal race** (Section A, modal root cause).
Its unit tests passed because they asserted a simulated history transition, not the customer journey — the
exact trap the directive calls out.

### Authentication (sign-in) modal root cause
A **fail-to-guest race**, not a real auth loss. `lib/cart.tsx` `init()` calls `GET /api/cart`; the BFF
(`app/api/cart/route.ts`) sets `logged_in = Boolean(session)` from `validatedSession()` (`lib/session.ts`),
which returns `null` on a **transient** re-validation fault **without clearing the cookie**. `init()`'s
`else` branch then set `mode='guest'`, and `shouldAutoOpenLogin` (`lib/checkout-gate.ts`) opened the
LoginModal over a still-signed-in payment journey. A hard reload (from the UPIRETURN3 guard or a Custom-Tab
recreation on UPI return) made the hiccup far more likely.

### Blank/grey transition root cause
Hard reloads: (a) the UPIRETURN3 `window.location.assign('/cart')`, and (b) the Chrome Custom Tab being
recreated on UPI return (a browser lifecycle event, not AKT code). AKT's own interim screen
(`PaymentBusyScreen`, `components/checkout/PaymentResult.tsx`) is a clean branded spinner on the page
background — **not** a grey box.

### The fix (commit `4b4bcd9`) — three logically separate changes
1. **Removed** the UPIRETURN3 form guard (`app/checkout/page.tsx`, `lib/checkout-nav.ts` +
   `lib/__tests__/checkout-nav.dom.test.tsx`). The in-page **overlay** guard (dismiss the Cashfree sheet on
   Back, no navigation) is kept.
2. **Global back model** — `lib/back-nav.ts` (`shouldSeedHomeGuard`, pure + unit-tested) +
   `components/BackGuard.tsx`, mounted once in `app/layout.tsx`. On a deep/external entry it seeds a Home
   floor **beneath** the landing page so the first Back stays in-app and lands on Home, and **only Home
   exits**. In-app navigation keeps its natural history (Checkout → Cart → Home), so those steps are
   unchanged. The seed is pure history manipulation (`replaceState` a marked floor at `/`, `pushState` the
   real page back on top with its original Next state) so the landing page never flashes or reloads on
   entry; a popstate onto the marked floor navigates to real Home (needed because Next 14's App Router
   leaves a foreign-state popstate stale — verified on staging).
3. **Stop the sign-in-modal race** — `/api/cart` faults now **retry** (up to 2×, staying in `loading`)
   instead of flipping to `guest` (`lib/cart.tsx`); and checkout never auto-opens the login modal while a
   payment excursion is in flight (`paymentInFlightRecently()` guard in `app/checkout/page.tsx`).

### Files/functions changed
`app/checkout/page.tsx` (removed form guard; auth-race guard), `lib/checkout-nav.ts` (removed
`shouldArmFormBackGuard`), `lib/cart.tsx` (`init` retry), `lib/back-nav.ts` (new `shouldSeedHomeGuard`),
`components/BackGuard.tsx` (new), `app/layout.tsx` (mount), `lib/__tests__/back-nav.test.ts` (new).

### Results
- Unit/type: `tsc` clean; `shouldSeedHomeGuard` 6/6; full suite 852 pass, 2 known pre-existing failures
  only (see Section E). **PASS (unit/type).**
- Desktop/Android in-browser: the seed+pop mechanism was validated in-pane on live staging (Back onto the
  seeded floor loads real Home). **PASS (in-browser mechanism)** — advisory only.
- Real-device S23 (WhatsApp → Chrome → … → UPI → return, scenarios A–K): **BLOCKED** on owner-assisted real
  UPI. Not claimed fixed until demonstrated on the device.

---

## SECTION B — COUPON REVALIDATION (P1)

### Shared-backend finding
Both apps call the **same** shared PHP react-api: cart update (`api-increase/decrease/add`,
`api-remove-cart-item`), `api-apply-coupon`, `api-remove-coupon`, `api-coupon-codes`, and
`api-view-checkout` (the authoritative revalidation). **The backend is NOT the bug** — on every summary read
it re-validates the coupon and signals ineligibility. The defect is **purely client-side in each app**: both
only *surface* a manual "Remove" and *block* Place Order instead of auto-removing.

### Website V2 root cause + fix (commit `a036027`)
`app/api/checkout/summary/route.ts` already detects a dropped coupon (`totals.couponDropped`) and returns
`coupon.invalidated = true` + a `coupon_invalid` block reason, while the dead coupon stays reserved. V2
rendered that as a **blocking** manual-REMOVE card (`app/checkout/page.tsx`). **Fix:** an effect now
auto-calls the existing `removeCode()` (DELETE `/api/cart/coupon`) when the backend reports
`coupon.invalidated`, then `loadSummary()` recalculates subtotal/discount/shipping/wallet/payable; a neutral
"<code> was removed — it no longer applies to this cart" note replaces the block, and the customer stays on
checkout and can pay. Backend stays authoritative (it alone decides invalidation); no coupon rules are
duplicated client-side; a valid coupon is untouched; wallet intent is independent and preserved; the effect
is keyed + ref-guarded so it fires once per invalidation and cannot loop. (The cart page never marks a
coupon invalidated — `lib/shared-cart.ts` always sets `false` — so checkout is the only V2 block point.)
- Results: `tsc` clean; full suite 852 pass / 2 pre-existing fails. **PASS (unit/type).** Staging + sandbox
  final-amount verification: pending deploy.

### New App root cause + fix (separate branch — DONE, not merged/deployed)
Same defect, client-side. The New App re-fetches totals on basket change but only renders a manual "Remove"
button + blocks Pay; its one auto-coupon effect (`AKT-CPNRESEL`, `CheckoutContext.tsx`) fires only on basket
**growth** to a *better* coupon and bails on any shrink. **Fix — branch `claude/coupon-auto-reval-ecedcf`
(commit `a4b6a71`) in the `nextgen-app` repo, NOT in PR #61:** a new `AKT-CPNREVAL` effect in
`CheckoutProvider` (`src/features/checkout/CheckoutContext.tsx`), directly after `AKT-CPNRESEL`, auto-invokes
the existing `removeCoupon()` when the applied coupon is ineligible, driven by a new pure predicate
`couponToRevalidate(...)` in `src/api/domain/coupon.ts` (mirrors the server's rule; prices/validates
nothing). Two cases: **A** — `totals.couponDropped === 'below_minimum'` with a `droppedCoupon.id` (server
already withdrew the discount; previously only a manual button); **B** — `totals.coupon` still non-null and
below its `minOrder` (joined case/space-insensitively to the prefetched coupons list, `isCouponEligible`) — a
safety net for an unpatched server/race. Guard is identical to `AKT-CPNRESEL` (`signedIn && active`, phase
idle, not refreshing/pending/removing) plus a once-per-reservation `revalDoneRef` so it fires once, never
retries a failed removal, and can't loop. The manual REMOVE stays as a fallback; no navigation; backend stays
authoritative. **No New App production deploy, no merge, no backend change.**
- Results: `tsc` clean; full Jest **2902 passed, 0 failed, 37 skipped**. Unit tests for `couponToRevalidate`
  (both cases, insensitive match, non-positive-basis guard, Case-A precedence) + a provider integration test
  for Case B; the prior manual-press tests were rewritten to assert the automatic path. **PASS (unit/type).**
- Needs owner-assisted device/staging testing: confirm which server shape the New App hits on a shrink (A vs
  B), that after auto-remove the customer stays on Checkout/Review with Place Order enabled at the un-couponed
  total, and no visible ₹0 flash during the refetch (production's 5-min gcTime should prevent it).

---

## SECTION C — CASHFREE TRANSITION / OVERLAY UX (P2)

### Actual SDK launch mechanism
`lib/cashfree-web.ts` → `@cashfreepayments/cashfree-js` v3 `load({mode})` then
`checkout({ paymentSessionId, redirectTarget: '_modal' })` — the **official, supported** in-page modal. It
injects `#cashfree-modal-container` into `document.body` as an overlay and removes it on close; card/netbanking
open a child popup, UPI shows an inline QR. No `return_url`/`order_meta`.

### Root cause of the "sliding/background" effect — EXPECTED SDK BEHAVIOUR, not an AKT defect
The AKT page "sliding behind" while Cashfree appears on top **is** the `_modal` overlay — Cashfree's own
design. Per the directive ("do not assume the overlay itself is a defect"), this is established as expected
SDK behaviour, not an AKT implementation issue. AKT adds **no** scroll-lock of its own around the launch, and
the interim screen (`PaymentBusyScreen`) is a clean branded spinner, not a grey box.

### The AKT-side defects were the blank/grey + unexpected movement — fixed by P0
The blank/grey transitions and the unexpected Cart/Checkout movement were caused by **hard reloads** — the
UPIRETURN3 `window.location.assign('/cart')` form guard and the amplified sign-in modal — both removed in
P0. The remaining hard reload on UPI return is the **Custom Tab recreation** (a browser lifecycle event,
outside AKT code).

### Changes made for P2
**None beyond P0**, deliberately. The overlay is by design; the actionable blank/grey cause is fixed by P0;
and replacing the integration mode (e.g. a full-page `return_url` redirect) would change the whole
payment-return lifecycle (callbacks, verification, history, wallet settlement, idempotency, restoration) —
the directive forbids that without analysis, and it is the separately-held **Step 3** (real Cashfree
`return_url` → `/checkout/return`) that needs its own owner approval. Making a speculative P2 change now is
exactly what the directive rules out.
- Results: root cause established. Before/after visual evidence (overlay unchanged by design; no blank/grey
  on Back): **BLOCKED** on owner-assisted real-device capture.

---

## SECTION D — REGRESSION (financial/commerce protections preserved)

No change to any of these; all are frontend/BFF-only edits with the money lifecycle untouched.
- **Wallet hold/settlement:** unchanged. Coupon auto-remove recalculates via the existing summary; wallet is
  independent of the coupon and preserved. **NOT REPRODUCED** (no regression path touched).
- **Coupon consumption / limits / idempotency:** unchanged — removal uses the existing authoritative
  `api-remove-coupon`; no coupon consumed before payment. **NOT REPRODUCED.**
- **Payment idempotency / backend-authoritative PAID / Cashfree verification:** untouched —
  `lib/cashfree-web.ts` and `/api/payment/status` unchanged; SDK result stays advisory-only. **NOT REPRODUCED.**
- **Checkout selection restoration / fresh order after terminal:** untouched (no change to
  `resolveIdentity`/place route). **NOT REPRODUCED.**
- **Stock validation/deduction:** unchanged (stock reservation stays disabled on V2 staging only, per the
  owner's separate authorization). **NOT REPRODUCED.**
- **New App API compatibility:** V2 changes touch zero New App files; the New App fix (separate) adds a
  client effect only, no API change. **NOT REPRODUCED.**
- Full V2 suite: 852 pass, 2 pre-existing failures only. **PASS (regression suite).**

---

## SECTION E — RELEASE

- **PR:** #61 (`AKTTools-Chaitanya/akt-website-v2`, `staging/parity-59-60` → `main`), **UNMERGED**.
- **Commits (this work, logically separated):**
  - `4b4bcd9` — P0 back-nav (global Home-exit model + sign-in-modal race).
  - `a036027` — P1 coupon auto-revalidation (V2).
  - New App P1 — **separate branch `claude/coupon-auto-reval-ecedcf` (commit `a4b6a71`) in the `nextgen-app`
    repo**, NOT in PR #61, not merged, not deployed. tsc clean; Jest 2902 pass / 0 fail.
- **Staging build:** NOT built/deployed yet — **awaiting owner approval** (the directive requires owner
  approval for staging deployment of new builds).
- **Pre-existing test failures (not introduced here):** `components/checkout/__tests__/PaymentResult.dom.test.tsx`
  (G2.2 PurchaseTracker-on-PAID) and `lib/__tests__/chrome.test.ts` (bottom-nav visibility). Both fail on the
  base branch before these commits.
- **Remaining blockers / owner interaction required:**
  1. **Approve staging deploy** of `staging/parity-59-60` (container-swap on KVM8, `--no-deps web` only).
  2. **Real-device S23 test** (owner performs the real UPI tap) for P0 scenarios A–K and the P1/P2 flows —
     mandatory before any PASS.
  3. New App fix session completion + its own staging/device test (owner-assisted).
  4. Decision on **Step 3** (real `return_url`), held pending separate approval.
