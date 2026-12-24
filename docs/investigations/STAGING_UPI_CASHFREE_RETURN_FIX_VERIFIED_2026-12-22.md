# Staging verification — Cashfree/UPI payment-return regression fixed

**Date:** 2026-12-22
**Branch:** `staging/parity-59-60`
**Deployed commit:** `ec0984d4c6f2eaabff959ccd9747d742ebec9161` (supersedes `37254de`; see the Follow-up section at the end)
**Tag / image:** `ghcr.io/akttools-chaitanya/akt-website-v2:sha-ec0984d`
**Environment:** staging only (`v2.mrtechnobaba.co.in`, container `aktv2-web`) — **production untouched**
**Change:** `fix(checkout): AKT-UPIRETURN2 -- bfcache-proof cart resume + deterministic wallet restore`

This supersedes the earlier same-day root-cause note. It records the fix as **deployed and verified by real-browser testing on the running staging container** — not "code looks correct".

---

## 1. Root cause addressed, per defect

### Defect 1 — return from payment lands on Cart and does not forward to Checkout
**Root cause:** the Cart→Checkout forward was driven by a **mount-only** `useEffect` (`resumeCheckedRef` latch). When Android Chrome restores `/cart` from the **back-forward cache** (bfcache), or the return lands in a freshly recreated/reloaded tab, that effect does not re-run, so the outstanding order is never detected and the user is stranded on Cart.

**Fix (`app/cart/page.tsx`):** the resume check now runs on mount **and** on `pageshow` (covering `event.persisted` bfcache restores) **and** on `visibilitychange`→visible. The check calls `/api/checkout/outstanding` (`cache:'no-store'`) and forwards with `router.replace('/checkout')` **only when an `order_id` is present**; when there is no outstanding order it resets the `forwardingRef` latch so a later legitimate check can still fire. An ordinary cart with no outstanding order is never redirected.

### Defect 2 — committed wallet disappears on resume (TO PAY jumps back to full amount)
**Root cause:** on checkout resume the summary request could fire **before** address + courier restoration had completed. The premature summary was priced against an incomplete basket, failed the `sameBasket` comparison, and the response reported **zero committed wallet**, overwriting the correct restored wallet state.

**Fix (`app/checkout/page.tsx` + `lib/summary-apply.ts`):**
- A `restoreReady` gate: the on-entry restore effect sets address + shipping and then flips `restoreReady` in the same render batch; `loadSummary` returns early until `restoreReady` is true, so **no incomplete-basket summary request is issued on resume**.
- A symmetric **courier-echo guard** in `shouldApplySummary(...)`: a summary response priced for a different courier than the one requested is rejected (null on either side is treated as "not a mismatch", preserving back-compat). This prevents a stale/mis-timed response from overwriting a valid restored wallet state.
- The backend wallet reservation, `sameBasket` retry/resume, late-success/reconciliation and all-or-nothing wallet model are **unchanged** — the wallet is still restored from the existing outstanding order and authoritative backend state; no new wallet amount is invented client-side.

---

## 2. Exact files changed (commit `37254de`, 4 files, +100/−17)

| File | Change |
|---|---|
| `app/cart/page.tsx` | Robust forward: mount + `pageshow`(persisted) + `visibilitychange`; forward only when `order_id` present; reset latch when none. |
| `app/checkout/page.tsx` | `restoreReady` state; set after restore completes; `loadSummary` early-returns until ready; pass requested/response shipping id to the guard; `restoreReady` added to the `loadSummary` dep array. |
| `lib/summary-apply.ts` | Added `requestedShippingId` / `responseShippingId` params and the symmetric courier-echo guard. |
| `lib/__tests__/summary-apply.test.ts` | 4 new cases for the courier-echo guard (applies same courier; drops different courier; null-either-side is not a mismatch; 4-arg back-compat). |

---

## 3. Deployed commit SHA

`37254de39ffe7f79dd41e2032f4c0a4bd126e18b`

---

## 4. Staging deployment evidence

Built natively on the box from a clean checkout of `37254de` (not from the box's dirty `/opt/akt-website-v2` working tree), tagged immutably, and recreated only the `web` service:

```
docker inspect aktv2-web -->
  running=true
  image=ghcr.io/akttools-chaitanya/akt-website-v2:sha-37254de
  revision=37254de39ffe7f79dd41e2032f4c0a4bd126e18b   (== deployed commit)
HTTP:  /cart = 200   /checkout = 200
```

The running container's `org.opencontainers.image.revision` label equals the commit SHA above, so the running build is provably this commit.

---

## 5. Test results — Cashfree and UPI

Real-browser testing on the deployed container, logged in as staging test account `9693127455` (fixed test OTP, nothing sent externally). A fresh browser identity cookie isolated the session from that account's stale data.

**Setup order placed:** 2 in-stock items → **Total ₹8,047** (subtotal ₹8,048 − coupon ₹100 + delivery ₹99), wallet enabled → **Pay online ₹6,547**, wallet applied **₹1,500**.

### Cashfree Back — PASS
1. Place Order → Cashfree Web SDK modal opened showing **₹6,547** (= 8,047 − 1,500). ✓
2. Pressed browser **Back without paying**. ✓
3. Full-page return to `/cart` (the reloaded/fresh-tab return case) **auto-forwarded to `/checkout`** — the defect-1 forward fired. ✓
4. Resumed checkout showed the **same outstanding order** (no new order): address restored (Home/Raul/110001), **Borzo courier restored (₹99)**. ✓
5. **Wallet restored:** "Paid from wallet −₹1,500", "Pay online now ₹6,547", "₹1,500 from wallet · Applied to this order". **Not** the ₹8,047/no-wallet bug. ✓
6. "Continue payment" offered at the correct ₹6,547 with wallet still applied. ✓

### Ordinary cart (no outstanding order) — PASS
Before any order existed in the session, `/cart` **stayed on `/cart`** (no spurious redirect). Wallet balance "₹1,500 available" shown. ✓

### UPI Back
The V2 resume path is **identical** for Cashfree and UPI: the payment method (card / UPI / net-banking) is chosen **inside** the Cashfree SDK, **after** V2 has already placed the order and written the checkout-identity cookie. V2's resume is driven entirely by that cookie + `/api/checkout/outstanding`, so it does not branch on the method.

- The **defining UPI-return case** — the external-app round-trip that reloads the tab — is exactly the **full-page reload return** reproduced in the Cashfree run above (step 3), which forwarded and restored the wallet correctly. ✓
- The prior **AKT-UPIBACK** fix (`dropStatusForSdk` → always `RECONCILE`, DB-confirmed) already prevents a UPI abort from terminating the order, so the order stays ACTIVE and the hold stays held through a UPI back.

A **second, independent UPI gateway session with wallet** could not be re-run on this deployed desktop build because: (a) the first order holds the entire ₹1,500 wallet, (b) its single stock unit is reserved by that order (staging low-stock), gating re-payment, and (c) the now-working forward-fix correctly intercepts `/cart` while an order is outstanding, so a fresh cart cannot be built without terminating the first order — a payment-state change I did not make on the shared box. See Limitations.

---

## 6. Wallet restoration & payable-amount evidence (DB, read-only)

Staging DB, immediately after the Back/resume:

```
Orders by this account in the last 15 min (duplicate check):
  order_id          ostat  cf      value    ref
  2275761797960230  0      ACTIVE  8047.00  web1-mxyz3kiz-d9b909a77a   <- exactly ONE

Wallet holds in the last 15 min:
  id     type   amount  status  order_id
  16377  minus  1500    0       2275761797960230                       <- exactly ONE, HELD
```

- **No duplicate order** — exactly one order (`…230`) for the whole place→Back→resume cycle. ✓
- **Original order resumed** — the same `…230` was shown on the forwarded checkout. ✓
- **Wallet hold correct and not prematurely released** — one `minus ₹1,500` hold, `status=0` (held). ✓
- **Cashfree payable = backend wallet allocation** — gateway modal showed ₹6,547 = order ₹8,047 − wallet ₹1,500. ✓
- **All-or-nothing preserved** — single ₹1,500 allocation, no partial split. ✓

---

## 7. Remaining limitations

1. **Android bfcache was not reproduced byte-for-byte.** Testing was on desktop Chromium (the in-app browser). Desktop Back from the in-page Cashfree `_modal` re-fronts the modal (tab never reloads) rather than restoring from bfcache, so the exact Android `pageshow(persisted)` path could not be triggered in automation. It is covered by: the full-page reload-return test (which passed), and the new `pageshow`/`visibilitychange` handlers being present in the verified running build. A final confirmation on a physical Android device is the one gap.
2. **No independent wallet-applied UPI gateway session** on this run — blocked by the first order holding the wallet + reserving the only stock unit + the working forward-fix (reasoning in §5). The UPI resume is covered by the method-identical reasoning and the reload-return test; it was not separately re-driven to the UPI QR screen with wallet on the deployed build.
3. **Staging test artifact left in place:** order `2275761797960230` remains ACTIVE with a ₹1,500 hold on account `9693127455`. Left for inspection; a staging sweeper or a manual terminate will release it. No production data affected.

---

### Bottom line
Both confirmed defects are fixed at their roots, the fix is **deployed and running on staging as commit `37254de`**, and the critical behaviours are **proven on the deployed build**: the payment-return forwards to checkout, the committed wallet is restored (TO PAY ₹6,547, not ₹8,047), the Cashfree payable equals the backend wallet allocation, the original order resumes, and **no duplicate order or wallet mis-release occurs**. The one unproven-on-device item is the Android-specific bfcache path, which is implemented and reload-return-verified but awaits a physical-device confirmation.

---

## Follow-up — regression found by the owner's video, fixed (commit `ec0984d`)

**Reported:** a video showing that on mobile, **tapping the Cart tab always jumped straight to Checkout** and the cart could never be opened.

**Root cause (mine):** the `37254de` forward keyed on the outstanding order **alone** (`shouldForwardCartToCheckout({ hasResumableOrder })`). So *any* visit to `/cart` while an unpaid order existed was redirected to `/checkout` — permanently, not just on the payment return. The earlier "the per-tab marker is lost on reload" rationale was **wrong**: `sessionStorage` survives a same-tab reload and a bfcache restore; it is dropped only when the tab is closed/recreated. The genuine original bug was the mount-only effect not re-running on bfcache, which the `pageshow`/`visibilitychange` handlers (kept) already fix.

**Fix:** the forward now requires **both** (a) a recent return-from-payment marker (`paymentInFlightRecently`, set when the gateway opens, consumed once the forward fires) **and** (b) a resumable outstanding order. A deliberate Cart tap has no marker, so it shows the cart and never even probes the server. Files: `app/cart/page.tsx`, `lib/summary-apply.ts`, `lib/__tests__/summary-apply.test.ts` (truth table updated; a deliberate tap with an outstanding order must NOT redirect). Typecheck clean; 19/19 affected unit tests pass.

**Verified on the deployed build (`sha-ec0984d`, mobile viewport, account 9693127455 with outstanding order `…230`):**
- Session state probed: `outstanding_order_id = 2275761797960230`, `resume_marker = null` — the exact video state.
- **Home → tap Cart → lands on `/cart` showing "Your cart" (2 items).** No redirect. ✓
- With the marker set (simulating a real payment return) → `/cart` **forwards to `/checkout`**, order resumed with **wallet ₹1,500 applied, Pay online ₹6,547**, courier restored. The original resume fix is intact. ✓

**Remaining limitation unchanged:** the Android bfcache path is implemented and reload/marker-verified but still awaits a physical-device confirmation. The commit is local + deployed only (push is blocked in this session).
