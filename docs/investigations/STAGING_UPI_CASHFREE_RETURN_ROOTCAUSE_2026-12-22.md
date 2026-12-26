# Staging UPI/Cashfree return-to-checkout — root-cause analysis (Phases 1–3)

**Date:** 2026-12-22
**Scope:** staging only (`aktv2-web`, `mrtechnobaba.co.in`). No production. No code changed yet.
**Status:** Phases 1–3 complete with evidence. Phase 4 (fix) and Phase 5 (deployed-build verification) **not started** — awaiting direction.

The two reproductions (owner, manual staging test):
- **Test 1 — Cashfree:** pay → Cashfree opens → Back → lands on **Cart** (not Checkout) → manual Cart→Checkout → **wallet IS applied.**
- **Test 2 — UPI:** pay → UPI → Back → lands on **Cart** → manual Cart→Checkout → **wallet is MISSING** (₹2,034 instead of ₹1,034).

There are **two independent defects**: (A) the Cart→Checkout auto-forward never fires (both tests); (B) the committed wallet is not restored on the UPI resume (Test 2 only).

---

## Phase 1 — What is actually deployed (PROVEN)

- Staging container `aktv2-web` runs `ghcr.io/akttools-chaitanya/akt-website-v2:sha-4dd4472`, image revision `4dd4472f1ca273d2304d9b0d360111da7de8e4b1` (up ~5 h at investigation time). The deploy override pins the sha tag. Local `HEAD = 4dd4472`.
- The "claimed fix" commit `4dd4472` ("AKT-UPIRETURN-FWD — resume cart→checkout on outstanding order alone") **genuinely changed** `app/cart/page.tsx`, `lib/summary-apply.ts`, `lib/__tests__/summary-apply.test.ts`, and no later commit touches those files.
- The earlier **AKT-UPIBACK** fix (2026-12-19) is also present: `lib/cashfree-web.ts:86-88` `dropStatusForSdk()` now returns **`RECONCILE`** for every SDK outcome (it no longer asserts `USERDROPPED`).

**Conclusion:** this is **not** a deploy-didn't-take problem. The code I claimed as fixed is running on staging. The fixes simply do not cover the failure the owner is hitting. My earlier "fixed" was premature.

---

## Phase 2/3 — Backend state of the exact order in the video (PROVEN, read-only staging DB)

Order `2275781797957054` (the order_id visible in the WhatsApp video), account `claude.qa.7000900045@example.com`:

| field | value |
|---|---|
| `order_status` | **0** (ACTIVE / unpaid) |
| `cashfree_order_status` | **ACTIVE** |
| `order_mode` | Online Payment |
| `client_order_ref` | `web1-mxyx7hzz-22f7314319` |
| `order_value` | ₹2,034 |
| wallet row `16376` | type `minus`, amount **₹1,000**, status **0 (HELD)** — not released, not swept |

**So the backend is healthy and the order is fully resumable with its wallet intact.** The failed UPI attempt terminated nothing and released nothing — the AKT-UPIBACK `RECONCILE` change is working exactly as intended (a UPI-back no longer flags the identity terminal). The Cashfree amount of ₹1,034 in the video = ₹2,034 − ₹1,000 wallet, confirming the wallet WAS applied at placement.

**Therefore both symptoms are purely frontend.** No money is at risk; no wallet is wrongly reserved, released, or deducted.

---

## Defect A — Cart→Checkout forward never fires (both Cashfree and UPI)

**Mechanism.** The forward lives in `app/cart/page.tsx` as a **mount-only** `useEffect`, latched by `resumeCheckedRef`:

```js
const resumeCheckedRef = useRef(false);
useEffect(() => {
  if (resumeCheckedRef.current) return;      // runs at most once per mounted instance
  resumeCheckedRef.current = true;
  // fetch /api/checkout/outstanding; if order_id -> router.replace('/checkout')
}, [router]);
```

When the customer presses browser Back from the payment leg and the browser restores `/cart` from the **back-forward cache (bfcache)**, the page is **not re-mounted** — React does not re-run `useEffect`, and `resumeCheckedRef.current` is still `true` from the earlier visit (the first `/cart` visit, before any order existed, when `/api/checkout/outstanding` returned null). So the resume check never re-runs and the forward never fires. On Android Chrome (the owner's environment) Back is frequently a bfcache restore, which is why it fails every time.

**Evidence it's the gap, not a theory:** the account screens already defend against exactly this — `app/account/page.tsx:52,83`, `app/account/orders/page.tsx:59,66`, `app/account/orders/[id]/page.tsx:42` all re-fetch on a `pageshow`/bfcache Back-Forward restore. **Cart and Checkout have no `pageshow`/bfcache handling at all** (`rg pageshow|bfcache|persisted app lib components` returns only the account pages). The forward was built for a *fresh reload* on return (the cart comment even says "a mobile browser may RELOAD this tab"), but a bfcache restore is not a reload, so the one code path that was supposed to catch the return is skipped.

**This also explains why it fails for BOTH tests** — it is navigation-level and independent of what the payment did, matching the observation that terminal/wallet state (which differs between the two tests) is not the cause of A.

---

## Defect B — committed wallet not restored on the UPI resume (Test 2)

**What should happen.** On resume, `/api/checkout/summary` restores the committed wallet when `sameBasket` is true:

```js
// app/api/checkout/summary/route.ts:74-82
const { identity, sameBasket } = resolveIdentity({ lines, addressId, shippingId, useWallet, couponId, serverGrandTotal }, uid);
const committed = sameBasket && identity.orderId && identity.walletAmount > 0 ? Math.min(identity.walletAmount, grand) : null;
const walletApplied = committed ?? (useWallet ? Math.min(walletBalance, grand) : 0);
```

`resolveIdentity` (`lib/checkout-identity.ts:272-281`, AKT-WRESUME) matches on the **stored** wallet flag, so the live toggle reading `false` on entry does **not** by itself break the match. The courier id is `${kind}:${courier}` (e.g. `standard:Borzo`) — **stable** across re-quotes — so it is not the mismatch source either. With the order ACTIVE and the hold held, the committed ₹1,000 should come back. In Test 2 it did not (summary returned `applied_paise = 0` → `TO PAY ₹2,034`).

**Mechanism — the summary race the guard does not fully close.** `loadSummary` fires several times on a resume (on-entry restore sets the address; the cart then settles its `cart_hash`; the return-from-UPI-app `visibilitychange`/`focus` fires the idle re-read). The current guard `shouldApplySummary` (`lib/summary-apply.ts`, AKT-UPIRETURN) only drops a response that is (i) not the latest `reqId`, or (ii) priced for a different `address_id`. It does **not** guard the `shipping_method`/basket dimension: a `loadSummary` that runs after the address is restored but **before `shippingMethod` is restored** (or on a `visibilitychange` re-read, which calls `loadSummary()` directly) sends **no `shipping_method`**, so the server's `resolveIdentity` key uses a different `shippingId` than the placed order → `sameBasket = false` → `committed = null` → `applied = 0`. If that response is the latest `reqId` and echoes the same (restored) address, `shouldApplySummary` **lets it through**, overwriting the basket-matched summary and dropping the committed wallet.

The code's own comment admits the guard is incomplete: *"That race is timing-dependent, so the wallet 'sometimes' survives the round trip"* (`checkout/page.tsx:273-280`). The UPI path makes the losing ordering far more likely than the Cashfree-sheet path because the UPI excursion leaves the browser tab and fires an extra `visibilitychange`-driven `loadSummary` on return — which is exactly why Test 1 (Cashfree, no tab-leave) keeps the wallet and Test 2 (UPI, tab-leave) drops it, on an identical basket.

> This is a **frontend display** failure only. The DB proves the wallet money is held and the order is resumable — the UI is failing to *show* the restored allocation, not mis-accounting it. Wallet selection remains all-or-nothing; no partial-wallet behaviour is involved.

---

## Proposed fixes (NOT yet applied — for approval)

**A — forward on bfcache return.** In `app/cart/page.tsx`, re-run the outstanding check on `pageshow` (the `event.persisted` bfcache-restore signal) and on `visibilitychange`→visible, not only on mount — mirroring the account pages. Keep the existing mount path. Guard so an ordinary cart with **no** outstanding order never redirects (the forward must still key on `order_id` present).

**B — close the summary race on the basket dimension.** Make the committed wallet survive regardless of `loadSummary` ordering, by one of: (i) extend `shouldApplySummary` to also reject a response that dropped an already-shown committed wallet for the same order/basket; and/or (ii) on resume, send the restored `shipping_method` on every `loadSummary` (never fire a resume `loadSummary` without the restored courier), so no in-flight call can produce `sameBasket=false` for the resumed order. No change to backend APIs, wallet accounting, reservation/release, or same-basket/changed-basket semantics.

**Phase 5 (required before calling it fixed):** deploy to staging (manual immutable-tag swap), then on the **deployed build** verify, Cashfree and UPI **separately**, all eight points (checkout opens; gateway opens; Back returns to the right place; correct outstanding order resumed; wallet availability + selection restored; Cashfree amount correct; no duplicate order; no wallet wrongly reserved/released/deducted), **plus** an ordinary cart with no outstanding order that must NOT redirect. Real browser; physical Android device if reconnectable.

---

## What is NOT yet proven (honesty)

- Defect B's exact losing interleaving has **not been captured live** (network trace of the `/api/checkout/summary` request/response on the UPI resume). The mechanism is derived from the code paths + the code's own "timing-dependent" admission + the DB-proven healthy backend; a browser reproduction with the Network panel would pin the precise request that wins. Recommended before/with the fix per the owner's Phase 2.
- Defect A's bfcache-vs-reload behaviour on the owner's specific device has not been observed live; the code gap (no `pageshow` handler on cart/checkout) is proven, and it matches "fails on both tests".
