# AKT Production Wallet Safety — Read-Only Audit

**Date:** 2026-12-22 · **Environment:** PRODUCTION (`akinfotools.com`, live approot `/home/akinfotools/htdocs/responsive-akinfotools.com/approot`, DB `akinfotools-live`) · **Mode:** READ-ONLY (SELECT + source/log inspection only; zero writes)
**Question:** does production wallet **display** and wallet **placement** use the same available-balance calculation (net of active holds), for both Website V2 and the New App?

---

## 1. Executive verdict — PRODUCTION IS WALLET-SAFE (Case A)

**Display and placement both subtract active wallet holds on production.** The deciding flag `app_wallet_spendable` is **ON** (enabled 2026-10-28), with no config override, so every placement path computes `settled − reserved`, and the hold-aware display flag is also on. The ₹1,000 / Order A / Order B example produces **exactly** the expected result (₹500 eligible wallet, ₹500 new hold, ₹1,534 Cashfree). The live ledger shows **zero** New-App/V2 stranded holds, **zero** holds on paid orders, and **zero** released holds on paid orders.

**No flag change and no code change are required.** One non-safety code divergence from staging exists (the wallet-vs-Cashfree *routing* line uses gross on prod, net on staging) — it is backstopped by the AKT-WSPEND guard while the flag is on and causes no wrong charge; aligning it is an optional consistency cleanup, not a fix. **Do not change anything without separate approval** (and nothing is needed).

This directly overturns the staging report's open-risk flag: the "AKT-WSPEND is staging-only" note was dated 2026-10-25 and predated the production enable on 2026-10-28.

## 2. Exact effective values of all five flags

Query: `SELECT flag_key, enabled, grp, updated_on FROM akt_feature_flag_tbl` on `akinfotools-live`.

| flag | DB value | effective | scope | updated_on |
|---|---|---|---|---|
| **app_wallet_spendable** | **1** | **ENABLED** | global row | 2026-10-28 10:47:40 |
| app_wallet_hold | 1 | ENABLED | global row | 2026-10-23 18:15:54 |
| app_wallet_holdaware_balance | 1 | ENABLED | global row | 2026-11-11 05:11:58 |
| app_drop_reconcile | 1 | ENABLED | global row | 2026-11-06 18:38:45 |
| app_payment_level | 0 | DISABLED | global row | 2026-10-23 13:24:20 |

- **Effective = DB value.** `config/instant_search.php` defines **no** `app_wallet*` / `app_drop_reconcile` / `app_payment_level` key (grep returned none), so the `feature_flag()` fallback cannot silently open a gate; the DB row is authoritative.
- **No per-request override** exists for these flags (they resolve only from `akt_feature_flag_tbl` or `config->item()`), so device/browser traffic cannot flip them.
- **Consumers:** `app_wallet_spendable` → `akt_app_wallet_spendable_on()` (helper:895-899) used by `Product.php` routing/deduction and `sendOrderByWallet`; `app_wallet_holdaware_balance` → `api-view-checkout`/`api-get-cart` display; `app_wallet_hold` → hold-creation status; `app_drop_reconcile` → the RECONCILE arm of `dropcashfreetransaction_post`; `app_payment_level` → unrelated (off).

## 3. Production deployed-code identification

Live tree confirmed by the liveness check (only two roots carry `akt_app_wallet_helper.php`: the live `responsive-akinfotools.com` tree and staging). `akt_owner_key` appears in 4 files (not the stale `htdocs/akinfotools.com` tree, which has zero).

- `helpers/akt_app_wallet_helper.php` — **md5 `7aedc447d8d5388a473780ef691da17e`**. `akt_app_wallet_spendable()` at :912-916 is byte-identical in logic to staging: `settled = getCustomerWallet(); if(!spendable_on()) return settled; return akt_app_wallet_available(settled, akt_app_wallet_reserved())`. `akt_app_wallet_available()` :74, `akt_app_wallet_reserved()` :164, `spendable_on()` :895.
- `modules/react-api/controllers/Product.php` — **md5 `634f754953f6176bad067cb60f957cbf`**, 5435 lines.
- `modules/react-api/controllers/Walletholdworker.php` — **present** (sweeper deployed).
- `helpers/common_helper.php` `getCustomerWallet()` at :523 — sums `status='1'` only (gross settled). Confirmed.

**Production has the same wallet-helper implementation as the staging build investigated on Dec 22, with one Product.php routing-line divergence noted in §4.**

## 4. Display vs placement calculation comparison

### Display (both apps read this)
`Product.php` `api-view-checkout` (:2876 `wallet_amount = getCustomerWallet()`, then behind `app_wallet_holdaware_balance` → `akt_app_wallet_available($data['wallet_amount'], akt_app_wallet_reserved($email))` at :2883) and the cart branch (:1452/:1459, :1505/:1506). Flag on → **displayed balance = settled − active holds (NET).**

### Placement
Three sites, all reached via `submitcheckout_post`:

1. **Wallet-vs-Cashfree routing** — `Product.php:4107`:
   ```php
   $customer_available_wallet = getCustomerWallet($user_email);           // GROSS
   if($customer_available_wallet >= $orderValue && $selected_payment_type=='wallet') sendOrderByWallet(...);
   else sendOrderByCashfree(...);
   ```
   **Divergence:** staging uses `akt_app_wallet_spendable()` (NET) at the equivalent line (:4322). Production uses GROSS here.
2. **Wallet-only path** — `sendOrderByWallet` re-reads NET under a per-customer lock and **refuses** if `spendable < orderValue` (`Product.php:4192-4211`, AKT-WSPEND; whole guard gated on `app_wallet_spendable`). So an order misrouted here by the gross test does **not** over-debit — it fails safe ("Part of your wallet balance is reserved for another order… Please try again"), leaving the order unpaid and retryable.
3. **Partial wallet+Cashfree** — `sendOrderByCashfree` :4491: `$walletAmount = akt_app_wallet_spendable()` (NET), `$orderAmount -= $walletAmount`, hold written for the NET amount (:4497).

**Net effect with the flag ON:** every placement outcome is net-of-holds. The gross routing line is backstopped by (2) and bypassed for large orders by (3), so **display and placement agree**. The only observable consequence of the divergence is a narrow, money-safe functional edge: an order fully covered by *gross* wallet but not by *net* (a partial hold present) is **refused with a retry message** instead of being routed to the partial wallet+Cashfree split that staging would offer. No wrong charge, no over-debit.

**If the flag were OFF** (it is not): `spendable()` would return gross everywhere, (2)'s guard would not run, and placement would use gross while display stayed net → the harmful Case B. This is the scenario the flag protects against; it is not live.

## 5. Aggregate wallet-ledger audit (production, read-only)

`akt_wallet_tbl` `type='minus'` distribution:

| status | meaning | rows | amount |
|---|---|---:|---:|
| 1 | settled debit | 2,615 | ₹2,689,049 |
| 0 | active hold | 442 | ₹310,380 |
| 2 | released | 53 | ₹41,915 |

Scoped checks:
- **Active holds on New-App/V2 orders (client_order_ref non-empty): 0.** All 442 active holds are website/legacy (empty ref) — the pre-existing multi-year backlog, out of scope and untouched by the New-App release machinery.
- **New-App/V2 holds by status (ref non-empty): 56 settled (₹83,535) + 53 released (₹41,915) + 0 active.** Every New-App/V2 hold has resolved to paid-promoted or gateway-verified-released; **none stranded.** The designed lifecycle is working in production.
- Customers with >1 active hold: **91** — all website/legacy (New-App active holds = 0); the website has always held-without-sweeping, tolerated for years. Not a new defect.
- **Active hold (status 0) on an order already PAID: 0.** No dangling hold on a paid order.
- **Released hold (status 2) on an order now PAID: 0.** No money was handed back on an order that is also paid — the critical late-payment/money-creation invariant holds with zero violations.

## 6. Suspicious production records

**None.** The two danger queries (active-hold-on-paid, released-hold-on-paid) both returned **0**. The 442 legacy active holds are a known, pre-existing, out-of-scope backlog (website/legacy, empty ref), not corruption introduced by the wallet-hold work. No record required inspection of individual customer data; no PII was read or is reported.

## 7. The ₹1,000 / Order A / Order B calculation on production

Inputs: settled credit ₹1,000; Order A active hold ₹500 (status 0, unpaid); Order B gross ₹2,034, `payment_type='wallet'`.

Trace through the **live** code with `app_wallet_spendable=1`:
1. Routing `:4107`: `getCustomerWallet()` = gross **₹1,000**. `1000 >= 2034`? **No** → `sendOrderByCashfree` (partial path). (The gross-vs-net divergence is irrelevant here because the order exceeds even gross.)
2. Deduction `:4491`: `walletAmount = akt_app_wallet_spendable()` = `settled 1000 − reserved 500` = **₹500**. `orderAmount = 2034 − 500 =` **₹1,534**.
3. Hold `:4497`: writes `minus 500 status=0` for Order B.

| Item | Expected | Production outcome |
|---|---:|---:|
| Settled wallet credit | ₹1,000 | ₹1,000 |
| Order A active hold | ₹500 | ₹500 (untouched) |
| Order B eligible wallet | ₹500 | **₹500** |
| Order B new hold | ₹500 | **₹500** |
| Total reserved | ₹1,000 | **₹1,000** |
| Cashfree payable for Order B | ₹1,534 | **₹1,534** |

**Production matches the expected table exactly.** Order A's ₹500 hold is neither consumed nor released by placing Order B.

## 8. Website V2 risk assessment

V2 sends a yes/no `use_wallet` flag only (`app/api/checkout/place/route.ts:51,125`) and treats the backend `order_amount` as authoritative (:150); display reads `api-view-checkout.wallet_amount` (`summary/route.ts:130`). Both the net display and net placement are backend properties, and the backend is net on production. **V2 is wallet-safe on production.** V2's `dropTransaction('RECONCILE')` on basket change (:109) reaches the gated release only when `app_drop_reconcile` is on (it is) and only releases on gateway-confirmed terminal state — safe.

## 9. New App risk assessment

New App posts `payment_type` (flag, no amount) to the **same** `api-submit-checkout` → `submitcheckout_post`; display reads the same `api-view-checkout`. So it inherits the same net calculation. **New App is wallet-safe on production for the amount calculation.** Its one additional behaviour (documented in the staging report): on a *changed-basket* placement where a prior wallet order is not yet gateway-terminal and the customer re-enables the wallet, it can create a second concurrent wallet hold — but with the flag on, the second placement reserves `settled − reserved` (nets out the first hold), so this does **not** over-reserve; it is the normal two-order case and is handled correctly. No New-App stranded holds exist in production (§5: 0 active).

## 10. Does production need a change?

**No change required — flag or code.** All wallet-correctness flags are already on; the ledger is healthy; display and placement agree.

Optional, low-priority, **not a fix:** align `Product.php:4107` to use `akt_app_wallet_spendable()` (as staging does) so the wallet-vs-Cashfree routing is net-consistent and the narrow "refused with retry" edge (§4) becomes a clean partial-payment route. This is a UX/consistency improvement, gated and money-safe either way, and must go through the normal `migration/CLAUDE.md` deploy contract with separate approval.

## 11. Exact recommended correction (if ever approved)

Only the optional §10 item. In `modules/react-api/controllers/Product.php` at the `submitcheckout_post` routing (prod :4107), replace `getCustomerWallet($user_email)` with `akt_app_wallet_spendable($user_email, $this->input->post('client_order_ref'))`, matching staging :4322. No helper, DB, or flag change. Website/legacy behaviour is preserved because `spendable_on()` returns gross for an empty `client_order_ref`.

## 12. Backward-compatibility impact

- **Website / legacy checkout:** unaffected now and unaffected by the optional §10 change — `akt_app_wallet_spendable_on()` returns false for an empty `client_order_ref`, so `spendable()` returns `getCustomerWallet()` unchanged for every website/legacy order. The 442 legacy active holds keep their behaviour.
- **New App / V2:** already on the net path; the optional change only removes the gross-routing edge, never alters a charged amount.
- **No DDL, no data migration**; `status=2` is an existing value.

## 13. Confirmation of read-only conduct

This audit performed **no** production writes or operational changes. Every database access was a `SELECT` (feature flags, aggregate ledger counts, scoped `EXISTS` checks). All code, config, and log access was read-only (`grep`, `sed`, `md5sum`, file-existence tests). No feature flag was changed, no wallet hold created/settled/released, no order or payment created, no Cashfree call, no SMS/WhatsApp, no worker/cron/script that mutates data, no deploy or restart. One earlier attempt that would have *printed* DB credentials to stdout was blocked by auto-mode and was **not** retried or worked around; the credentials were used only in-process (never displayed).

---

*Evidence: live approot `/home/akinfotools/htdocs/responsive-akinfotools.com/approot` — `Product.php` (md5 634f754953f6176bad067cb60f957cbf), `helpers/akt_app_wallet_helper.php` (md5 7aedc447d8d5388a473780ef691da17e), `helpers/common_helper.php`, `Walletholdworker.php`, `config/instant_search.php`; `akt_feature_flag_tbl` and aggregate `akt_wallet_tbl`/`akt_checkout_tbl` reads on `akinfotools-live`. Companion: `WALLET_RESERVATION_INVESTIGATION_2026-12-22.md` (staging).*
