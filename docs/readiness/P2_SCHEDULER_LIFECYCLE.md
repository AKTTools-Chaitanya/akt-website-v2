# P2 — AKT Website V2: Scheduler, Sweeper & Worker Audit

**Phase:** P2 — background processing + website-order lifecycle compatibility.
**Date:** 2026-12-20.
**Method:** **read-only** inspection of the **live** server (`ssh akt`) — PHP logic (`react-api` controllers/helpers), `/etc/cron.d/*`, user crontabs, worker headers. **No DB queries, no writes, no credential files, no production mutation.** This supersedes the snapshot-based P0 scheduler notes where they conflict (the snapshot was stale for react-api).

---

## Headline — OQ-1/OQ-2/OQ-3 resolved, and a P0/P1 assumption corrected

**Website orders join the shared backend lifecycle *identically* to App orders. The one channel-gated cron *includes* them. No exclusion gap.** The earlier worry (web orders tagged a different channel and skipped by the shared crons) applied to the **retired PHP `storefront_v2`**, not the current Next.js site.

**Key correction:** the current **`akt-website-v2` (Next.js) creates orders via `api-submit-checkout` → `Product::submitcheckout`, which hardcodes `platform='m', mobile_app_order=1`** (`Product.php:4058-4059`, unconditional). Its own code header states it uses *"the SAME endpoints the New App production build uses… NO new endpoints"* (`lib/checkout-api.ts:7,363`). So at the backend a website order is **indistinguishable from an App order** except by the additive `client_order_ref` column. The `platform='w'/'wm'` path, the `akt_web_payment_reconcile_helper.php` (WRR, flag **OFF**) and the `storefront_v2` Worker/Reaper all serve the **older, separate PHP storefront** (`/v2/*` routes, still routed but not used by the Next.js site).

---

## 1. Scheduled-job inventory (live `/etc/cron.d` + user crontabs)

**Production** — user `akinfotools`, targeting the legacy docroot `htdocs/akinfotools.com/*.php` (curl-wrappers) and `responsive-akinfotools.com` (CLI workers). All operate on `akt_checkout_tbl` by `order_id` unless noted:

| Job | Schedule | Effect | Channel filter | Web-order (`platform='m'`) covered? |
|---|---|---|---|---|
| assign-order-invoice-number.php | */3 min | invoice_number + price/gst/sales records | none (`order_payment_status=1 & empty`) | ✅ |
| update-cashfree-transaction.php | */5 min | payment_status/order_status/transaction_id, wallet status | **txn-id back-fill gated `platform='m' AND mobile_app_order=1`**; other flips order_id-only | ✅ **included** (web = 'm') |
| update-order-charges.php | */30 min | GST/sales/prices snapshot, order_value, used_coupon | none (old `platform='m'` filter commented out) | ✅ |
| update-shipping-status.php | */5 min | assigned-order shipping status | none | ✅ |
| parse-ship-rocket-orders.php | */10 min | Shiprocket status history | none (order_id) | ✅ |
| cron-push-notifications.php | */5 min | admin push broadcast | mobile FCM tokens | n/a (mobile push) |
| send-emails.php | */1 min | email outbox | none | ✅ |
| conversionpoller (curl) | */5 min | OC lead ETL (reads app+web) | none | ✅ (reads both) |
| orders_v2/cron/refresh (curl) | */5 min | `orders_v2_index_tbl` projection (tags source A/M/W) | read-all | ✅ (tagged) |
| **walletholdworker run** (CLI) | ***/15 min** | release wallet holds for FAILED/EXPIRED under `GET_LOCK('wdrop_<oid>')` | order-keyed | ✅ |
| walletholdworker monitor | hourly | health/alert | — | — |
| **stockreservationworker run** (CLI, `akinfotools` crontab) | ***/5 min** | release expired stock reservations under `wdrop` lock | order-keyed | ✅ |
| accountdeletionworker run/monitor | */2 min, */30 min | GDPR deletion lifecycle | order-agnostic | ✅ |

**Staging** — user `mobiletestingstaging`, targeting `mrtechnobaba.co.in` (what the Website V2 build currently points at). **Runs ONLY:** `walletholdworker run` (*/15), `walletholdworker monitor` (hourly), `accountdeletionworker run/monitor`, and `couriercron` (*/5). **Does NOT run:** stock-reservation worker, Cashfree reconciliation, invoice, shipping, order-charges, push, email, Shiprocket, orders_v2 projection.

**System (root crontab):** AI-gateway ingests (ga4/gsc/merchant/db/snapshot), `refresh_products.sh` (*/15 — **Website V2 Meili index**), `refresh_prod_app_search.sh` (app search), session GC, origin probe, phone-dup monitor. **No react-api lifecycle jobs in root's crontab** — they live under the site users, as above.

---

## 2. Wallet / stock / coupon lifecycle workers (as actually deployed)

All three are **CLI-only** (`is_cli()` first line → `show_404` over HTTP), **idempotent**, and serialize per-order on the shared **`GET_LOCK('wdrop_<order_id>')`** — the same lock the payment webhook/confirm path holds, so a worker and a live payment can never race on one order.

- **`Walletholdworker.php::run`** — releases wallet HOLDs for terminal (FAILED/EXPIRED) orders; `monitor` alerts. Scheduled on **both** staging (*/15) and production (*/15). *(The P0-named `terminate_and_release()/may_release()/release_decision()` live in `helpers/akt_app_wallet_helper.php`, present on the live server, absent from the snapshot.)*
- **`Stockreservationworker.php::run`** — releases expired stock reservations (PHP-clock bound, never MySQL `NOW()`); scheduled on **production only** (*/5, `akinfotools` crontab).
- **Coupon reservation release** — handled inside the react-api checkout/confirm path + the above sweepers under the same `wdrop` lock (consume 0→1 at paid; release on terminal).

Because website orders are `platform='m'`, every one of these workers covers them with no channel caveat.

---

## 3. Website-order compatibility verdict (per OQ)

| OQ | Question | Verdict |
|---|---|---|
| **OQ-1** | Does react-api tag website orders so the channel-filtered crons include them? | **RESOLVED ✅** — website orders are `platform='m', mobile_app_order=1` (unconditional in `submitcheckout`), so they pass the `update-cashfree-transaction` gate and are processed identically to App orders by every shared cron. |
| **OQ-2** | Is the wallet-hold worker real and scheduled, and does it cover web orders? | **RESOLVED ✅** — `Walletholdworker.php` exists on the live server and is cron-scheduled on staging **and** production (*/15); order-keyed `wdrop` lock covers web orders. |
| **OQ-3** | Could a dashboard Cashfree webhook race the confirm path on web orders? | **RESOLVED ✅ (for the Next.js site)** — that race was specific to `storefront_v2` ('w'/'wm') orders with their own `notify_url`. Next.js orders ('m') use the **same** webhook/confirm path as the App — no new race. |

---

## 4. Findings

| ID | Sev | Finding | Consequence / Action |
|---|---|---|---|
| P2-1 | **Resolved (was High)** | OQ-1 — website orders join the shared lifecycle identically (`platform='m'`). | The P0 "channel-exclusion" risk is **void for the Next.js site**; it only ever applied to the retired `storefront_v2`. |
| P2-2 | **MED (test-env)** | **Staging runs only the wallet-hold, account-deletion and courier crons.** Cashfree reconciliation, invoice, shipping, order-charges, Shiprocket, push/email and the orders_v2 projection are **production-only**. | A website order placed on **staging** will **not** auto-reconcile / get an invoice / ship-status / orders_v2 row. For P3/P8 full-lifecycle tests on staging, invoke those CLIs manually (read the exact job from §1) or scope the test to wallet-hold release, which *is* scheduled. **Not a website defect** — a staging limitation to plan tests around. |
| P2-3 | LOW (hygiene) | The shared curl-cron wrappers live in the **legacy docroot `htdocs/akinfotools.com`**, not the real approot `responsive-akinfotools.com`; they serve App **and** website orders. | Per the retirement plan: **relocate, don't delete**, before retiring the legacy docroot (else web + app order processing stops). |
| P2-4 | INFO | `storefront_v2` (`/v2/*`) is **still routed** on the backend although the Next.js site doesn't use it; its Worker/Reaper + the WRR reconcile helper (flag OFF) serve only legacy 'w'/'wm' orders. | Confirm no residual `/v2/*` traffic before any delete; safe to leave dormant. Ensures the "no `storefront_v2`" rule is clean. |

---

## 5. Exit criterion & next phase

**P2 exit criterion — met:** every relevant lifecycle process has documented ownership, trigger, schedule, operational status and **verified website-order compatibility**. Website-created orders participate in the same backend lifecycle as New-App orders (they *are* `platform='m'` orders), confirmed against the live server. The only operational caveat is the **staging cron subset (P2-2)**, which shapes how P3/P8 lifecycle tests must be run, not whether the architecture is sound.

**Next (P3):** New App canonical regression baseline — preserve the New App test corpus (payment E2E groups A–F, resume/F-2, coupon/wallet/order-lifecycle) and build the App→Website traceability matrix, so each canonical scenario has a website equivalent.
