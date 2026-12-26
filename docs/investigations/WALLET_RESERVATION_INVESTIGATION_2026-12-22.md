# AKT Wallet Reservation Investigation — Shared PHP Backend vs Website V2 vs New App

**Date:** 2026-12-22 · **Environment:** staging (`mrtechnobaba.co.in` / DB `akinfotools-staging`) · **Mode:** READ-ONLY (no code/DB/hold changes, no payments, no deploys)
**Trigger:** live device test where V2 displayed **₹500 wallet / ₹1,534 online** but placement produced **₹1,000 wallet / ₹1,034 online**, and a prior order's ₹500 hold appeared to have been released.
**Reference records:** customer `claude.qa.7000900045@example.com`; orders `2275781797941726` (new), `2275781797938004` (prior); wallet rows `16375` (new hold), `16373` (prior hold).

---

## 1. Executive summary

**The observed behaviour is NOT a wallet-accounting defect on staging. It is a display-freshness artifact.** The money math was correct at every step; the customer's ledger reconciles exactly (₹0 created, ₹0 lost).

What actually happened, proven from the ledger + the sweeper log + the code:

1. Order `...004` was placed at **16:43** holding ₹500 (the whole wallet then). It was never paid.
2. A **second ₹500 top-up** was credited at **17:42**, so settled rose to ₹1,000 while `...004` still held ₹500 → **available ₹500**. The checkout screen read this and showed **₹500 wallet / pay ₹1,534**.
3. At **17:45:02** the background **wallet-hold sweeper (AKT-WHSWEEP) released `...004`'s ₹500 hold** — because `...004`'s Cashfree order had reached a terminal/unpayable state, verified by an independent gateway read. Available legitimately rose to **₹1,000**.
4. Order `...726` was placed **after** 17:45. Placement re-derived the authoritative figure `spendable = settled 1000 − reserved 0 = ₹1,000`, held ₹1,000, charged ₹1,034 online. **Correct for that instant.**

The "discrepancy" is a **legitimate, gateway-verified hold release that landed between the checkout display (≤17:45) and the order placement (>17:45).** The display was stale; placement was authoritative and correct. The shift moved money **from online into wallet** — the customer's favour — and the total (₹2,034) never changed.

**Central question — "Can an existing order's wallet reservation be consumed, released or overwritten when another order is placed?"**
- **Consumed / overwritten by Order B: NO.** Order B derives its own hold from `settled − reserved` at its own moment and never reads or writes Order A's wallet row.
- **Released: YES, but never by the act of placing Order B.** A hold is released only by the independent, gateway-gated path (sweeper, or the app's drop/reconcile signal) and **only after Cashfree confirms the order TERMINATED/EXPIRED** so no late payment can succeed. That release is correct and safe.

**The one real risk is PRODUCTION, and it is conditional on a feature flag.** Staging is correct because `app_wallet_spendable=1` makes placement subtract holds. If that flag is OFF on production (prior deployment notes say the fix was staging-only), production placement falls back to gross `getCustomerWallet()` which ignores holds, and the view-vs-place gap becomes a genuine over-reservation in the customer's **disfavour**. **This must be verified on production (read-only) before closing the item** — see §13.

**Classification: not Case A or B on staging.** Closest is a mild **Case C (behavioural / display-freshness)**: the checkout screen can present a wallet figure a concurrent background release or top-up has since changed. The financially dangerous variant exists **only if a production flag is off (latent Case A on prod)** — unverified, see §13.

---

## 2. Exact root cause / what is unresolved

### Root cause of the *observed* numbers (fully resolved)
A **time gap** between two authoritative reads of the same quantity:
- **Display read** — `/api/checkout/summary` → backend `api-view-checkout`, hold-aware (`app_wallet_holdaware_balance=1`): `available = settled − activeHolds`. Taken while `...004`'s ₹500 hold was active → **₹500**.
- **Placement read** — backend `submitcheckout_post` → `akt_app_wallet_spendable()` (`app_wallet_spendable=1`): `available = settled − reserved`. Taken after the sweeper released `...004` → **₹1,000**.

Both reads use the *same formula*; they disagree only because the sweeper changed `reserved` (₹500 → ₹0) between them. **Evidence:** `logs/wallet_hold/sweep.log:6868` — `2026-12-22 17:45:02 AKT-WHSWEEP released order=2275781797938004 amount=500`.

### What is NOT the cause
- Not over-reservation: placement held exactly `settled − reserved` for the state at its instant.
- Not Order B consuming/overwriting Order A's hold: Order B never touches `16373`.
- Not a premature release: `16373` went 0→2 only after the gateway independently confirmed `...004` terminal (§3).
- Not money loss/creation: final ledger reconciles (§7).

### Unresolved (requires user go-ahead — production is out-of-bounds for this read-only pass)
- **Production feature-flag state** of `app_wallet_spendable` and `app_wallet_hold`. If `app_wallet_spendable` is OFF on production, the production placement path is `getCustomerWallet()` (gross, holds invisible), which **does** over-reserve and makes the view/place gap harmful. Staging cannot answer this; it must be read on `akinfotools-live` (read-only), which auto-mode blocks without explicit approval.

---

## 3. Shared PHP backend call flow (authoritative, from current staging code)

All paths below are in `modules/react-api/controllers/` and `helpers/akt_app_wallet_helper.php` on the staging approot.

### 3a. Available-balance display — `api-view-checkout`
`Product.php` (view-checkout branch, ~`:3044`): `$data['wallet_amount'] = getCustomerWallet($email);` then, behind `app_wallet_holdaware_balance`, replaced with `akt_app_wallet_available(settled, akt_app_wallet_reserved($email))` (`Product.php:3044-3051`; same shape at the cart branch `:1601-1608` / `:1650-1651`). So the **displayed** balance is net-of-holds.

### 3b. Placement routing + hold amount — `submitcheckout_post`
- Wallet-vs-Cashfree routing (`Product.php:4322`):
  ```php
  $customer_available_wallet = akt_app_wallet_spendable($user_email, $this->input->post('client_order_ref'));
  if($customer_available_wallet >= $orderValue && $selected_payment_type == 'wallet'){ $this->sendOrderByWallet(...); }
  else { $this->sendOrderByCashfree(...); }
  ```
- Partial wallet + online amount and the hold written (`Product.php:4702-4727`):
  ```php
  $walletAmount = akt_app_wallet_spendable($useremail, $this->input->post('client_order_ref'));
  $orderAmount  = $orderAmount - $walletAmount;               // what Cashfree is asked to collect
  ...
  $this->qm->insert("akt_wallet_tbl", array('type'=>'minus','amount'=>$walletAmount,'status'=>$__wstatus,'order_id'=>$oid, ...)); // the hold
  ```

### 3c. The spendable helper (`helpers/akt_app_wallet_helper.php`)
```php
function akt_app_wallet_spendable($email,$ref=null,$flag=null){
  $settled = getCustomerWallet($email);                       // sums status=1 only
  if(!akt_app_wallet_spendable_on($ref,$flag)) return $settled; // <-- gross fallback (flag off / empty ref)
  return akt_app_wallet_available($settled, akt_app_wallet_reserved($email)); // settled − reserved
}                                                             // :117-122
function akt_app_wallet_spendable_on($ref,$flag=null){
  if(trim((string)$ref)==='') return false;                   // empty ref => NEVER net (website/legacy)
  if($flag!==null) return (bool)$flag;
  return feature_flag('app_wallet_spendable') ? true : false;  // :94-98
}
function akt_app_wallet_available($settled,$reserved){         // :74-82
  if($reserved===null) return 0;                               // fail-closed: unreadable => expose nothing
  $v=(int)$settled-(int)$reserved; return $v>0?$v:0;
}
function akt_app_wallet_reserved($email){ ... SUM(minus,status=0) ... return null on query failure; } // :204-213
```
`akt_app_wallet_reserved_sql()` sums `type='minus' AND status=0` holds whose order carries a `client_order_ref` (New-App/V2 refs only). `getCustomerWallet()` sums `status=1` rows and is the gross settled balance — the known "holds invisible" helper, **mitigated** here by `spendable()` when the flag is on.

### 3d. Hold lifecycle — settle / release
- **Settle (promote)** on confirmed payment: the status-promotion path `UPDATE ... status=1 WHERE order_id=? AND status=0` (payment-status + webhook paths). A hold becomes a real debit only on payment.
- **Release (never a credit)** — `akt_app_wallet_release()` (`helper:227-258`):
  ```sql
  UPDATE akt_wallet_tbl SET status=2
   WHERE order_id=? AND user_id=? AND type='minus' AND status=0
     AND NOT EXISTS (SELECT 1 FROM akt_checkout_tbl  c WHERE c.order_id=w.order_id AND c.payment_status=1)
     AND NOT EXISTS (SELECT 1 FROM akt_cashfree_webhook_tbl k WHERE k.order_id=w.order_id AND k.payment_status='SUCCESS')
  ```
  It writes `status=2`, never a credit row (money never left settled, so crediting would create money). Two `NOT EXISTS` clauses are the late-payment net.
- **Release gate** — `akt_app_wallet_release_decision()` (`helper:304-335`) refuses unless: hold is status 0; order not backend-paid; pre-terminate gateway state `none`; **an independent post-terminate GET shows `TERMINATED`/`EXPIRED`** (`akt_app_wallet_terminal_unpayable`, `:280-286`); post-terminate gateway state `none`. "Anything that merely *looks* finished" refuses.
- **Orchestration** — `akt_app_wallet_terminate_and_release()` (`helper:397+`) holds `GET_LOCK('wdrop_<order>')` (the webhook's own lock) across read→terminate→re-read→update, so a payment cannot be recorded inside the window. Eligibility is **data-driven, not flag-gated**: returns `no-hold` / `not-new-app` before any gateway call.

### 3e. What *triggers* a release
1. **App definitive-failure signal** — `User.php::dropcashfreetransaction_post()` (`:4669`). `USERDROPPED`/`FAILED`, or `RECONCILE` **only when `feature_flag('app_drop_reconcile')`** (`User.php:4715`). All reach the same gated `terminate_and_release()` (`User.php:4809-4810`, logs `AKT-WHOLD order=... release=<reason>`). A reconcile **never** moves wallet money by itself (`AKT-RCNCL refund-skipped`, `:4733-4745`); it only lets the gated release run.
2. **Background sweeper** — `Walletholdworker.php`: *"contains NO release logic of its own. It selects candidates and calls `akt_app_wallet_terminate_and_release()`, the same function the app's failure path uses"* (`:15-20`). Candidate query `w.status=0` past a cutoff (`:130-135`); calls the helper per candidate (`:195`), logs `released order=... amount=...` (`:208`). **This is what released `...004` and `...726`.**

---

## 4. Website V2 call flow

V2 is a BFF over the shared `react-api`. It **sends a yes/no wallet flag, never an amount**; the backend decides.

- **Display:** `app/api/checkout/summary/route.ts:130` `available_paise: toPaise(totals.walletBalance)` where `walletBalance` = backend `api-view-checkout.wallet_amount` (net-of-holds under the prod/staging flag).
- **Placement:** `app/api/checkout/place/route.ts` sends `useWallet` (`:51`, `:125`, `:172`) and `serverGrandTotal`; the authoritative amount comes back as `result.orderAmount` (`:150`, comment `:146-149` "the AUTHORITATIVE amount is the backend's order_amount EXACTLY"). The on-screen payable is a **display-only** clamp (`displayPayable`, `:151`; `committedWallet`, `:152`) kept "separate from the authoritative amount" (`:167`).
- **Basket-change reconcile (AKT-BASKETTERM):** `place/route.ts:109-110`
  ```ts
  if (!sameBasket && outgoing?.orderId && outgoing.terminal !== true) {
    await dropTransaction(session.token, outgoing.orderId, 'RECONCILE');
  }
  ```
  Comment `:103-108`: RECONCILE "asserts nothing: the backend releases the hold ONLY on its own independent re-read that no attempt could still settle, so a still-settleable order stays ACTIVE and a late SUCCESS is never lost." **This is V2's intentional stacked-hold avoidance**, and it is gated by the same `release_decision()`. (In the observed incident the sweeper, not this path, released `...004` — see §7 timeline.)
- **Identity / idempotency:** one signed `akt_checkout_identity` cookie per basket; a same-basket retry reuses the `web1-...` ref so the backend returns the existing order (no second hold). Different basket → new ref → new order (+ the reconcile above).

## 5. New App call flow (from source trace of `nextGenApp`, branch `integration/cfupiweb-v54`)

Mirrors V2 by design ("New-App parity" is cited in V2's own comments).

- **Display:** shows `api-view-checkout.wallet_amount` verbatim — `adapters/checkout.ts:89 walletBalance: v.wallet_amount`; `CheckoutContext.tsx:1555`. No client-side hold subtraction.
- **Toggle:** `walletOn` boolean, all-or-nothing (`CheckoutContext.tsx:841`); no amount input.
- **Placement sends a FLAG, not an amount:** `legacy/checkout.ts:351 payment_type: p.useWallet ? 'wallet' : 'cashfree'`; endpoint **`api-submit-checkout`** (`:386`) — the **same** backend method V2 uses → `Product.php::submitcheckout_post`. Ref format `app<versionCode>-...` (`services/checkout.ts:43-46`), non-empty → qualifies for `spendable()` net calc exactly like V2's `web1-` ref.
- **Cross-order release:** changed-basket mint calls `resolveDropped(outgoingOrderId, true)` → `reportFailed` → `dropTransaction(orderId,'USERDROPPED')` → `api-dropped-cashfree-transactions` → `terminate_and_release()` (`CheckoutContext.tsx:2678`; `legacy/checkout.ts:483-519`). Acts only on backend-confirmed `order_terminal===true` (`:513`) — **never force-releases a live hold**.
- **Resume/retry:** reuses the stored ref / `payment_session_id`, creates no new order or hold (`CheckoutContext.tsx:2619,2729,3586-3611`).

## 6. Side-by-side comparison

| Dimension | Shared backend | Website V2 | New App |
|---|---|---|---|
| Wallet input to placement | decides amount | yes/no flag (`useWallet`) | yes/no flag (`payment_type`) |
| Placement endpoint | `submitcheckout_post` | `api-submit-checkout` | `api-submit-checkout` (same) |
| Available calc (display) | `api-view-checkout`, net under `holdaware` flag | shows backend value | shows backend value |
| Available calc (placement) | `spendable()` = net under `spendable` flag; else gross | n/a (backend) | n/a (backend) |
| Hold model | status 0 hold, promote on pay, release 0→2 | backend | backend |
| Second concurrent hold possible? | yes (data permits) | same-basket: no; changed-basket w/ non-terminal prior + wallet re-enabled: **yes** | **same — yes on changed-basket path** |
| Cross-order release trigger | sweeper / drop signal, gated | RECONCILE on basket change (gated) | USERDROPPED on basket change (gated) |
| Force-release a live hold? | **never** (gateway-verified) | no | no |

**Verdict:** identical behaviour across both apps — the backend is the single source of truth and both post only a flag. Any correctness property is a backend property.

## 7. DB / ledger evidence (customer `claude.qa.7000900045@example.com`)

**Current feature flags (staging):** `app_wallet_spendable=1`, `app_wallet_hold=1`, `app_wallet_holdaware_balance=1`, `app_payment_level=0`.

**Ledger (`akt_wallet_tbl`, newest first):**

| id | type | amount | status | order_id | gw status | created_on | meaning |
|---|---|---|---|---|---|---|---|
| 16375 | minus | 1000 | **2** | ...941726 | — | 17:4x | new order hold, later released |
| 16374 | add | 500 | 1 | — | PAID | 17:42:35 | 2nd top-up credited |
| 16373 | minus | 500 | **2** | ...938004 | — | 16:43:24 | prior order hold, released 17:45 |
| 16372 | add | 500 | 1 | — | PAID | 16:38:01 | 1st top-up credited |
| 16371 | add | 500 | 0 | — | ACTIVE | 15:01:44 | abandoned top-up (uncredited) |
| 16370 | add | 500 | 0 | — | ACTIVE | 14:57:15 | abandoned top-up (uncredited) |

**Orders (`akt_checkout_tbl`):** both `order_status=0`, `payment_status=0`, `order_value=2034`, `order_mode='Online Payment'`; `...938004` ref `web1-mxylv6mt-...`, `...941726` ref `web1-mxyo2ylq-...`. (The DB `cashfree_order_status` column reads `ACTIVE`, but it is **stale** — the release path reads the gateway live, not this column.)

**Timeline (proven):**
```
16:38:01  add ₹500 (16372, PAID)                      settled 500
16:43:24  order ...004 placed, hold ₹500 (16373)      settled 500 / reserved 500 / available 0
17:42:35  add ₹500 (16374, PAID)                      settled 1000 / reserved 500 / available 500  <-- screen read 500
17:45:02  AKT-WHSWEEP released ...004 (16373 -> 2)     settled 1000 / reserved 0  / available 1000
~17:45+   order ...726 placed, hold ₹1000 (16375)     spendable = 1000-0 = 1000, online 1034
19:00:03  AKT-WHSWEEP released ...726 (16375 -> 2)     settled 1000 / reserved 0  / available 1000
```
Logs: `sweep.log:6868` (`...004 amount=500`), `sweep.log:6875` (`...726 amount=1000`).

**Final reconciliation (SELECT over the customer):**
`credited_paid=1000, add_pending_uncredited=1000, settled_debits=0, holds_active=0, holds_released=1500.`
→ **Spendable balance = 1000 − 0 = ₹1,000. Zero money created, zero lost.** Neither order paid, both holds correctly released. The two `add status=0` rows (₹1,000) are abandoned top-up attempts, correctly excluded from the balance.

## 8. Is the New App affected?

**Yes, identically to V2 — because the backend is shared and both post only a flag.** The New App has **no amount-level protection** (§5). Its only possible protection is structural (preventing a second concurrent wallet hold), and that protection is **strong but not absolute**: on the **changed-basket** path, if a prior wallet order is not yet gateway-terminal and the customer re-enables the wallet, two concurrent wallet holds can exist (`CheckoutContext.tsx:2642-2690` documented fall-through). So the New App is **exposed to exactly the same backend behaviour** V2 is. On staging (`spendable` on) that behaviour is correct; on production it depends on the flag (§13). **Do not assume the New App is safe because it keeps checkout state in memory — the placement API is shared and is the deciding layer.**

## 9. Does the defect cause double reservation / wrong Cashfree amount / cross-order release?

- **Double reservation:** **No, on staging.** With `spendable=1`, a second order reserves `settled − reserved`, which already nets out the first hold. A true double-reserve requires `spendable` OFF (production-conditional) **and** two concurrent holds — latent, §13.
- **Wrong Cashfree amount:** **No overcharge.** Cashfree is always asked for `order_value − walletAmount` where `walletAmount` is the authoritative placement figure. In the incident it charged **less** online (₹1,034) than displayed (₹1,534) because more wallet was legitimately available by placement time. The *disfavourable* direction (charge more online than displayed) requires `reserved` to **rise** between view and place — i.e. a concurrent new hold — which is the two-order scenario, flag-conditional on prod.
- **Cross-order hold release:** **Yes it occurs, but correctly and never caused by placing another order.** A hold is released only after the gateway independently confirms its order TERMINATED/EXPIRED, under a lock, with two late-payment guards. In the incident the **sweeper** released it, not the new order.

## 10. Recommended minimal correction

Staging needs **no accounting fix** — it is correct. Two improvements, in priority order:

1. **(Production correctness — highest) Confirm `app_wallet_spendable=1` on production.** This single flag is what makes placement net-of-holds and keeps display and placement on the same basis. If it is off, enabling it (the already-validated AKT-WSPEND path) is the minimal correction. Nothing else matters until this is settled.
2. **(UX / display-freshness — low, both apps) Re-fetch the authoritative wallet figure at the moment of placement and, if it differs from what was displayed, show a one-line confirm** ("₹X from wallet, pay ₹Y online") before committing — instead of letting the screen's earlier figure stand. This closes the view→place gap for both the favourable and (flag-off) unfavourable directions without touching the ledger. V2 already carries the authoritative `result.orderAmount`; the change is purely presentational.

**Do NOT** add a V2-only display workaround that hides the backend figure, and do **not** change the release gate — it is correct.

## 11. Regression test plan (both apps)

Backend (staging, existing harnesses extend cleanly):
- `spendable()` returns `settled−reserved` for a non-empty ref with flag on, and gross for empty ref / flag off (assert value **and** type).
- Placement with one active prior hold reserves `settled−reserved`, not gross (the ₹1,000-vs-₹500 case, flag on → ₹500).
- `release_decision()` refuses on every non-terminal gateway state; releases only on TERMINATED/EXPIRED; refuses when a SUCCESS webhook/`payment_status=1` exists (late-payment guard).
- Sweeper selects only `status=0` past cutoff and never releases a paid/settleable order.
- **View→place consistency probe:** snapshot `api-view-checkout.wallet_amount`, fire a sweeper tick that releases a prior hold, then place — assert the placement amount equals the *re-read* available and that the UI would reconfirm.

App (both V2 Vitest + New App Jest):
- Same-basket retry reuses the ref → no second order/hold.
- Changed-basket mint with a **non-terminal** prior wallet order → assert the stacked-hold fall-through is the intended path and that the authoritative amount is re-read (no stale display committed silently).
- Drop/RECONCILE/USERDROPPED acts only on `order_terminal===true`.

## 12. Files / functions to change if a fix is approved

- **Flag only (no code):** `akt_feature_flag_tbl` on production — set `app_wallet_spendable` (and confirm `app_wallet_hold`) per the AKT-WSPEND deployment, **after** a read-only production audit. No source edit if the fix is validated and present but disabled.
- **UX reconfirm (optional, presentational):** V2 `app/checkout/**` (consume `result.orderAmount` to gate a confirm) and New App `src/features/checkout/CheckoutContext.tsx` (the `payable` derivation `:1639-1640`). No change to `place/route.ts` money fields, no backend change.
- **No change** to `akt_app_wallet_helper.php`, `Product.php` placement, the release gate, or the sweeper — all correct.

## 13. Backward-compatibility & production risk

- **Staging:** all three flags on → display and placement agree on `settled − reserved`; behaviour correct and reconciling. No regression risk from leaving it as is.
- **Production (UNVERIFIED — the one open item):** `app_wallet_holdaware_balance` is on (display net, deployed 2026-11-11). But the placement-side fix `app_wallet_spendable` (AKT-WSPEND) and New-App hold creation `app_wallet_hold` (AKT-WHOLD) were, per deployment notes, **staging-only / deployed inert** on production. **If `app_wallet_spendable` is OFF on production, the production placement path is gross `getCustomerWallet()`** — holds invisible — so with any active hold at placement the customer is **over-reserved and charged more online than the net display showed** (the harmful direction). This is latent Case A on production and affects **both** apps.
  **Required next step (needs explicit user approval; auto-mode blocks production DB reads):** a read-only SELECT of `app_wallet_spendable` / `app_wallet_hold` on `akinfotools-live`, and the production ledger of any customer carrying a `client_order_ref` hold, to confirm whether the gap is live in production.
- **Compatibility:** website/legacy traffic (empty `client_order_ref`) is untouched by every helper — `spendable_on()` returns false for an empty ref, and `terminate_and_release()` returns `not-new-app` before any gateway call. Enabling the production flag changes only New-App/V2 placements.

---

## Appendix — the 12 backend questions, answered

1. **Does `api-view-checkout` subtract all active holds from available?** Yes, under `app_wallet_holdaware_balance` (on, staging+prod): `available = settled − akt_app_wallet_reserved()` (`Product.php:3044-3051`).
2. **Does `api-checkout-place` use the same calculation?** Yes on staging, via `akt_app_wallet_spendable()` (`Product.php:4322`, `:4702`) which is `settled − reserved` under `app_wallet_spendable` (on). **Production: unverified — if the flag is off it uses gross `getCustomerWallet()` (different basis).**
3. **Does place ever use the gross settled balance?** Only when `spendable_on()` is false — empty ref (website/legacy) or flag off. Non-empty V2/New-App ref + flag on → net. (`helper:94-98,117-122`.)
4. **Can place release another order's hold?** No. Placement writes only its own hold row; it never updates another order's wallet row. Releases happen only via `terminate_and_release()` on the drop/reconcile/sweeper paths.
5. **Is a hold uniquely tied to its order_id?** Yes — `akt_wallet_tbl.order_id` + `type='minus'`; every release/promote/refund is scoped `WHERE order_id=? AND user_id=?`.
6. **Concurrent double-reserve?** Each placement computes `settled − reserved` at its instant; with the flag on, a second concurrent order sees the first hold in `reserved` and nets it out. Gross-fallback (flag off) + two concurrent holds is the only double-reserve path — production-conditional.
7. **Transaction / locking?** Release runs under `GET_LOCK('wdrop_<order>')` (the webhook's lock) across read→terminate→re-read→update, plus two `NOT EXISTS` guards (`helper:227-258,397+`). Placement hold-insert itself is a single insert; idempotency is enforced by the `client_order_ref` (AKT-APPIDEM).
8. **Does retry create another hold?** No — same-basket retry reuses the ref → backend returns the existing order (no new hold). Both apps (§4, §5).
9. **Can an expired/released hold be reactivated?** No — release writes `status=2`; promotion filters `status=0` only; `AKT-CPNGUARD`/`AKT-WHRACE` explicitly never move a row out of 2. A late success on a released order is blocked by the `NOT EXISTS` guards.
10. **Does one order's failure release another's hold?** No. `terminate_and_release(order_id)` is scoped to that order_id; the sweeper iterates per-candidate, each gated independently.
11. **Idempotent on retry?** Yes — release UPDATE `WHERE status=0` matches no rows on a second call; terminate uses a deterministic `x-idempotency-key`; a retry against an already-TERMINATED order still recovers (verified terminal state wins over the PATCH HTTP code, `helper:304-335`).
12. **Consistently uses the whole eligible balance?** Yes — all-or-nothing: `walletAmount = spendable()` (the full eligible available), capped by order value; no partial-amount input in either app.

---

*Prepared read-only. No source, DB, hold, payment, deploy or merge was performed. Evidence: current staging code (`react-api/Product.php`, `react-api/User.php`, `react-api/Walletholdworker.php`, `helpers/akt_app_wallet_helper.php`), `logs/wallet_hold/sweep.log`, `akt_wallet_tbl` / `akt_checkout_tbl` on `akinfotools-staging`, Website V2 `app/api/checkout/*`, and a source trace of `nextGenApp` checkout.*
