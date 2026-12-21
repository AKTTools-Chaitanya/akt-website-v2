# New App vs Website V2 — UPI Back and Wallet Restoration

**Type:** Read-only investigation (no code changes, no orders, no backend changes).
**Date:** 2026-12-19
**Source of truth:** New App (`nextGenApp`, branch `integration/cfupiweb-v54`).
**Reproduction:** Owner, account `9693127455`, both apps — New App keeps the wallet applied on UPI-back; V2 does not.

Classification legend: **CONFIRMED** (source/runtime evidence) · **LIKELY** (evidence, not fully reproduced) · **BLOCKED** (needs a new order to prove).

---

## 1. Executive summary

Both apps drive the **same** shared backend (`api-dropped-cashfree-transactions`, via `dropTransaction(order_id, status)`). The divergence is **entirely in the frontend classification of the customer's return from the payment leg**, specifically *which drop status each app asserts*.

- **New App:** a return from an external UPI app carries **no SDK verdict**, so it is classified `unknown` and reconciled with **`RECONCILE`** — which *asserts nothing*. The backend re-reads Cashfree itself and terminates **only** an order with no attempt that could still settle. A still-settleable order stays **ACTIVE**, is **never flagged terminal**, and the in-memory wallet selection is preserved → **wallet stays applied.** (CONFIRMED)
- **Website V2:** the Cashfree **Web** SDK resolves a UPI-back as `error.code === 'payment_aborted'`, which V2 classifies `aborted` and maps to **`USERDROPPED`** — the *definitive-cancel* path that *asserts the customer abandoned the sheet*, letting the backend terminate/release **without independently proving the order dead**. If that produces a backend-terminal verdict, V2 flags the checkout identity **terminal**, so the next same-basket checkout mints a fresh order ref and **does not restore the wallet** → **wallet dropped, hold left reserved.** (CONFIRMED mapping; the per-run terminal reply is LIKELY/BLOCKED)

**First point of divergence:** the SDK-outcome → drop-status mapping. V2 sends `USERDROPPED` where the New App sends `RECONCILE` for the equivalent UPI return. The web SDK *cannot* distinguish "customer dismissed the sheet" from "customer bounced to a UPI app and came back" — both surface as `payment_aborted` — whereas the New App's native layer distinguishes an SDK `cancelled` verdict from a no-verdict external-app return and only the former gets the aggressive vocabulary.

**Control case (Cashfree sheet-close, works in V2):** closing the modal resolves as `closed`, which maps to `RECONCILE` → order stays ACTIVE → wallet restored. This is why Test 1 works and Test 2 does not, on the identical basket.

---

## 2. Exact New App UPI-back flow

File: `nextGenApp/src/lib/cashfree.ts`, `nextGenApp/src/features/checkout/CheckoutContext.tsx`, `nextGenApp/src/api/services/checkout.ts`.

1. **Sheet kept alive across the app-switch.** `launchMode="singleTask"` (AKT-CFTASK) keeps a **live** Cashfree sheet alive when the customer leaves to a UPI app; the SDK's own `singleTop` could not (`cashfree.ts:264-273`). Recovery machinery (AKT-CFREFRONT `MAX_REFRONT`, AKT-CFRETURN `COVERED_POLLS`) re-fronts or offers a way back, `cashfree.ts:150-251`.
2. **Return from the UPI app = no SDK verdict.** The verdict is `unknown` "by elimination" — `cancelled`/`failed` returned earlier, `paid`/`in-flight` refused by `sheetDenial` (`CheckoutContext.tsx:3272-3296`). The comment names it exactly: "the customer came back from GPay, PhonePe or a bank app and neither the SDK nor the server can say what happened."
3. **`unknown` arms RECONCILE.** `CheckoutContext.tsx:3296-3299`:
   ```
   if (verdict === 'unknown' && sheet.kind !== 'verify' && !noAttemptToVerify(settled)) {
     reconcileArmed.current = orderId;
     void reconcileDropped(orderId);
   }
   ```
   `reconcileDropped` → `resolveDropped(orderId, false, 'reconcile')` → `checkoutService.reconcile(orderId)` (`CheckoutContext.tsx:1174-1176`, `:1091-1093`).
4. **RECONCILE asserts nothing.** `api/services/checkout.ts:296-297` → `dropTransaction(orderId, 'RECONCILE')`. Comment (`:290-296`): "FAILED and USERDROPPED both ASSERT an outcome, and the backend reverses a settled wallet debit on that assertion. RECONCILE asserts nothing: the backend reads Cashfree itself, terminates only an [order with no attempt that could still settle]."
5. **Terminal only if the backend proves it.** `reconcileDropped` calls `markIdentityTerminal` **only** when `r.terminal` (`CheckoutContext.tsx:1176-1178`), and `r.terminal` is set by the backend's own independent re-read showing TERMINATED/EXPIRED with **no attempt that could still settle** (`:1158-1163`). A PENDING/NOT_ATTEMPTED attempt → `terminal=false` → **not** flagged → order stays ACTIVE.
6. **Destination = Checkout, wallet preserved.** On a non-terminal reconcile the phase returns to checkout; the in-memory `outstandingSameBasket` (`CheckoutContext.tsx:1509`) is still true and `committedWallet` (`:1603`) keeps the wallet ON, priced from the stored allocation `committedWalletAmount` (AKT-CMTAMT). Observed: **wallet still applied, continue available.**

**Sheet Back-press (not a UPI-app return)** is a separate branch: `verdict === 'cancelled'` → `setPhase({kind:'return-to-checkout'})` (`CheckoutContext.tsx:3252-3259`). It issues a *fire-and-forget* `resolveDropped(orderId, true)` early-release request (AKT-BENEFIT1, `:3220-3250`) but the backend **refuses** to release unless the gateway pre-state is `none` (no attempt) and an independent re-read says terminal (`:3224-3227`); for a pending UPI attempt it does nothing and the order stays ACTIVE. This branch **does not** call `markIdentityTerminal`.

---

## 3. Exact Website V2 UPI-back flow

File: `website_v2/lib/cashfree-web.ts`, `lib/payment-flow.ts`, `app/checkout/page.tsx`, `app/api/checkout/dropped/route.ts`, `lib/checkout-identity.ts`, `app/api/checkout/summary/route.ts`.

1. **Launch.** `launchCashfreeCheckout(sessionId)` opens the v3 `_modal` and races the SDK promise against a DOM close-detector (`cashfree-web.ts:161-181`). "UPI shows an inline QR" on desktop; on mobile web a UPI selection deep-links out.
2. **Classify.** A user cancel/abort resolves with `error.code === 'payment_aborted'` → `classifySdkResult` returns `{kind:'aborted'}` (`cashfree-web.ts:77-83`). A modal removed from the DOM → `{kind:'closed'}` (`:134-147`).
3. **Map to drop vocabulary.** `dropStatusForSdk(kind)` — **`aborted` → `USERDROPPED`; everything else (closed/redirect/error/details/unknown/sdk_error) → `RECONCILE`** (`cashfree-web.ts:65-66`).
4. **Orchestrate.** `runPayment` (`page.tsx:364-402`): launch → `dropStatus = dropStatusForSdk(sdk.kind)` (`:377`) → poll `/api/payment/status` → if unresolved/EXPIRED, `resolveDropped(ctx.orderId, dropStatus)` (`:394`) → `postDropped(orderId, status)` (`page.tsx:349-362`, `payment-flow.ts:154-178`).
5. **USERDROPPED asserts the drop.** `page.tsx:342-344`: "USERDROPPED … asserts the customer abandoned the sheet, so the backend may release the wallet hold **without waiting to independently prove the order dead**."
6. **Terminal flag.** `/api/checkout/dropped` (`route.ts:44-50`): `if (result.terminal) markIdentityTerminal(order_id, uid)`. Once terminal, `resolveIdentity` sets `sameBasket=false` (`checkout-identity.ts`: `existing.key===matchKey && existing.terminal !== true`), so `/api/checkout/summary` computes `committed = null` → `outstanding=false` (`summary/route.ts:78,88`) → **wallet not restored**; the next place mints a fresh ref.
7. **Held money.** If the backend did not release (pending attempt / `refuse:pre-state-*`), the hold stays reserved until the shared sweeper (~60 min, user's "6 hour" is an over-estimate). Account → Wallet shows **HOLD**, as observed.

---

## 4. First point of divergence

| | New App | Website V2 |
|---|---|---|
| Return from UPI leg | `verdict === 'unknown'` (no SDK verdict) | `kind === 'aborted'` (`payment_aborted`) |
| Drop status asserted | **`RECONCILE`** (asserts nothing) | **`USERDROPPED`** (asserts abandonment) |
| Can terminate a still-settleable order? | No — backend acts only on a provably-dead order | Yes — backend may terminate/release without proving dead |
| Identity flagged terminal? | Only via backend-proven `r.terminal` | Via backend `result.terminal` on the asserted drop |
| Result on identical basket | ACTIVE, wallet preserved | Terminal/fresh ref, wallet dropped, hold held |

The single decision that differs: **`dropStatusForSdk('aborted') === 'USERDROPPED'`** (`cashfree-web.ts:66`) vs the New App's `reconcile` for the equivalent return (`checkout.ts:296`). (CONFIRMED)

---

## 5. Parent order vs payment-attempt lifecycle

Both apps distinguish **attempt** status from **parent-order** status, and both treat a dropped/cancelled *attempt* as non-fatal to the *order* — unless a backend-authoritative terminal verdict says otherwise.

- **New App:** parent order stays **ACTIVE** after a UPI-app return (RECONCILE cannot terminate a settleable order). The UPI attempt may be PENDING; the backend reconciles it on its own clock; a late success still flips the order PAID. (CONFIRMED)
- **V2:** the parent order is pushed toward termination by the **asserted** USERDROPPED. Whether it actually terminates on a given run depends on the attempt's gateway state at the instant the drop call runs. (CONFIRMED mechanism; per-run state BLOCKED — provable only with a new order.)

---

## 6. Wallet hold / allocation

- **Hold model (shared):** wallet debit is a `status=0` HOLD, promoted to `status=1` on payment, released by `akt_app_wallet_terminate_and_release()` (refuses unless hold outstanding, order unpaid, gateway pre-state `none`, independent re-read TERMINATED/EXPIRED, all under `GET_LOCK`) or by the ~60-min sweeper (`config/akt_whold.php`). (CONFIRMED, `CheckoutContext.tsx:3220-3234`)
- **New App:** on UPI-back the hold is **preserved with the order** (RECONCILE doesn't force release of a settleable order), and the *allocation* is kept so the resumed order prices from it (AKT-CMTAMT). Wallet shows applied. (CONFIRMED)
- **V2:** USERDROPPED asks the backend to **release early**; for a pending attempt the backend refuses, so the hold sits reserved until the sweeper, while the identity may already be terminal → the fresh order sees a depressed live balance and no stored allocation → **wallet not applied.** (CONFIRMED mechanism)

---

## 7. API request/response comparison

| Operation | New App | Website V2 | Same? |
|---|---|---|---|
| Place order | shared place endpoint | BFF `/api/checkout/submit` → same shared endpoint | Equivalent |
| Cashfree init | RN SDK `doPayment(CFDropCheckoutPayment)` | Web SDK `checkout({paymentSessionId, redirectTarget:'_modal'})` | **Different SDK** (native vs web) |
| Payment status | `api-cashfree-payment-status` | `/api/payment/status` → same | Equivalent |
| **Dropped/cancel** | `dropTransaction(id, 'RECONCILE')` for UPI-app return | `dropTransaction(id, 'USERDROPPED')` for UPI-back | **DIFFERENT STATUS — root cause** |
| Reconciliation | backend re-read on RECONCILE | backend re-read on USERDROPPED | same endpoint, different assertion |
| Wallet summary | in-memory + hold-aware balance | `/api/checkout/summary` (identity cookie + stored allocation) | Equivalent model |

Both hit `api-dropped-cashfree-transactions`; the endpoint name is identical, the **asserted status is not**. (CONFIRMED)

---

## 8. Root cause

**Website V2 classifies a return from the UPI leg as a definitive user-cancel (`payment_aborted` → `USERDROPPED`), whereas the New App classifies the equivalent return as a no-verdict event and reconciles with `RECONCILE` (asserts nothing).**

- The Cashfree **Web** SDK conflates "customer closed/left the sheet" with "customer selected a UPI app and came back" — both surface as `payment_aborted`. V2's `dropStatusForSdk` treats that as the aggressive drop.
- The New App's **native** SDK separates an SDK `cancelled` verdict (sheet Back) from a no-verdict external-app return, and only the former uses declare/`USERDROPPED`; the UPI-app return uses `RECONCILE`. Even the sheet-Back branch does not flag the identity terminal.

Primary reference: `website_v2/lib/cashfree-web.ts:65-66` and `app/checkout/page.tsx:377,394` vs `nextGenApp/src/features/checkout/CheckoutContext.tsx:3296-3299` and `nextGenApp/src/api/services/checkout.ts:284-297`.

---

## 9. Minimal proposed V2-only correction (for approval — not applied)

**Do not assert `USERDROPPED` from the web SDK's `payment_aborted`.** Because on mobile web `payment_aborted` also fires for a mere UPI-app excursion, V2 should treat a return-from-payment as the New App's no-verdict case and send **`RECONCILE`** — i.e. change the mapping so the drop status is `RECONCILE` for the return paths (effectively `dropStatusForSdk` always `RECONCILE`, or `USERDROPPED` only where V2 can *prove* the sheet was dismissed with no attempt, which the web SDK cannot).

Effect: a still-settleable order stays **ACTIVE**, the identity is **not** flagged terminal, `/api/checkout/summary` keeps `outstanding=true`, and the wallet stays **applied** on the identical basket — exactly the New App. The hold releases via the backend's own re-read (RECONCILE path) or the ~60-min sweeper. **Frontend-only; no backend change; no new endpoint; preserves the shared wallet behaviour.**

Scope: `lib/cashfree-web.ts` (`dropStatusForSdk`) and/or `app/checkout/page.tsx` (`runPayment`'s `dropStatus`). Tests: `lib/*.test.ts` for the mapping, plus a checkout summary test asserting `outstanding=true` survives a UPI-back on an unchanged basket. **Trade-off:** losing the early `USERDROPPED` release means a genuinely-abandoned sheet's hold waits for the sweeper instead of releasing immediately — identical to the New App's UPI-app path, so this is parity, not a regression.

---

## 10. Regression test scenarios

| # | Scenario | Expected (New-App parity) | Status |
|---|---|---|---|
| 1 | **Cashfree sheet close, no method** (control) | `closed`→RECONCILE, order ACTIVE, wallet restored | CONFIRMED works in V2 |
| 2 | **UPI selected, Back** (the defect) | Order ACTIVE, wallet re-applied, "Continue payment" | FAILS in V2 today |
| 3 | **UPI pending, return** | Order ACTIVE, wallet applied, backend reconciles attempt | BLOCKED (needs order) |
| 4 | **UPI definitive failure** | Failed screen OR fresh order per backend terminal; hold released | BLOCKED |
| 5 | **Same-basket resume** | `outstanding=true`, wallet from stored allocation | CONFIRMED in V2 for the close path |
| 6 | **Changed basket** | key changes → wallet NOT re-applied, fresh allocation | CONFIRMED (both) |
| 7 | **Late payment success** | EXPIRED/ACTIVE → PAID wins; wallet promoted | CONFIRMED machinery present (both) |

---

## Boundaries honoured
Read-only. No code changes, no new orders, no payment attempts, no wallet/hold changes, no backend changes, no commits/pushes/merges/deploys. No production writes. Scenarios needing a new order are marked BLOCKED, not performed.

---

# ADDENDUM — 2026-12-22: the SECOND root cause (AKT-SELRESTORE), and the fix

**Status:** FIX IMPLEMENTED on `staging/parity-59-60` (website_v2). The 2026-12-19 analysis above is
correct but was **necessary, not sufficient**. After `dropStatusForSdk` was changed to always
`RECONCILE` (so a UPI-back no longer flags the order terminal), the owner still saw the wallet dropped
on return. This addendum records why, confirmed with the owner on 2026-12-22.

## The remaining cause — the remounted page re-presents a DIFFERENT basket

The web Checkout is a full page. Returning from the Cashfree leg on mobile web **remounts** it with
fresh React state: `addressId` reverts to the **default** address (`page.tsx` mount effect,
`list.find(is_default)`), `shippingMethod` to `null`, `useWallet` to `false`. The owner observed this
directly: *"I selected some other address … pressed back … some other default address got selected."*

`/api/checkout/summary` restores the committed wallet **only** when `resolveIdentity` returns
`sameBasket=true`, and `basketKey` includes `a=<addressId>` and `s=<shippingId>`. So an order placed
with a **non-default address or non-default courier** no longer matches its own stored key on return →
`sameBasket=false` → `committed=null` → wallet dropped, even though the order is correctly still ACTIVE
and the hold is still safe.

**Why the New App does not regress:** its native Checkout screen never unmounts across the UPI
round-trip, so its in-memory `addressId` + `option` are unchanged and `basketKey` still matches
(`nextGenApp/.../checkoutIdentity.ts` `basketKey` includes `a=` and `o=` too — identical model). The
divergence is **not** the key; it is that the web page loses the in-memory selection and the New App
does not.

## The fix — AKT-SELRESTORE (restore the selection on entry; no money-path change)

Re-present the SAME basket on entry, reconstructing the state the New App keeps in memory:

1. `lib/checkout-identity.ts` — record the RAW `addressId` + `shippingId` on the identity (record-only,
   like the New App's `billing`/`gst`; they never enter the hashed `key`, which already encodes them).
2. `app/api/checkout/place/route.ts` — persist those two raw ids alongside the existing identity write.
3. `app/api/checkout/outstanding/route.ts` (new, READ-ONLY) — returns `{address_id, shipping_id,
   wallet}` of an outstanding, **non-terminal** order, or null. Reads the signed httpOnly identity
   (user-bound); creates/releases no hold, prices nothing.
4. `app/checkout/page.tsx` — on entry, fetch the outstanding selection alongside the address book and
   pre-select the restored address + courier (`resolveEntrySelection`, pure helper in
   `lib/checkout-gate.ts`). A courier-reset guard keeps the addressId-change effect from nulling the
   restored courier. The wallet toggle is **not** force-set — it returns through the existing
   committed/outstanding path once the basket matches, so the wallet is never auto-applied to a
   genuinely different basket.

**Safety:** no pricing, amount, order, hold, or backend call changes. It only feeds the already-built
wallet restoration (AKT-CMTAMT / AKT-WRESUME) its correct inputs. A since-deleted address falls back to
the default (basket then genuinely different → wallet correctly not restored). A terminal order is not
re-presented as resumable.

**Tests:** `lib/__tests__/checkout-identity.test.ts` (+3, raw-field round-trip, not in the key),
`lib/__tests__/outstanding-selection.test.ts` (new, 7), `lib/__tests__/checkout-gate.test.ts` (+6,
`resolveEntrySelection`). Full affected set green; `tsc` clean.
