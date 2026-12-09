# AKT Website V2 — API Parity, Cron/Sweeper & Legacy Decommission Readiness Audit

**Date:** 2026-12-09  ·  **Type:** read-only evidence audit (no code/config/DB changed, nothing deployed)
**Scope:** Prove, at code level, that Website V2 reuses the New App's shared backend (APIs + business logic + background jobs) so the **legacy production website's own APIs and cron jobs** can be retired without breaking New App or Website V2.

Evidence classes used below: **[SRC]** verified from source code · **[RUN]** verified from live runtime · **[INF]** inferred, not fully traced · **[NV]** not accessible / not verified.

---

## 0. Executive summary

**A. Website V2 ⇄ New App API parity — PASS.** From login through checkout, Website V2 calls the **same shared `api-*` backend endpoints** as the New App, through a thin Next.js BFF proxy that preserves the wire contract (same paths, `POST` + `application/x-www-form-urlencoded`, raw `Authorization` token, same identity model). The `react-api` controllers that serve those endpoints are **caller-agnostic** — there is no website-vs-app branching anywhere in the money path — so both frontends run identical order / coupon / wallet / payment logic against the same tables. Website V2 holds **no independent source of commerce truth**. One minor payment-path difference (below), non-blocking.

**B. Cron/sweeper ownership — PASS, with one structural caveat.** Website V2 **ships no cron of its own** (containers: `web` + `meilisearch` only). All order/payment/wallet background processing is done by **shared backend sweepers** that already serve the New App. The caveat is purely *physical location*: several shared sweepers (Cashfree reconciliation, invoice numbering, shipping status, order-charges) live as PHP scripts **inside the legacy `htdocs/akinfotools.com/` docroot** yet operate on the shared live DB — so "deleting the legacy website" must not delete these.

**C. Legacy decommission readiness — CONDITIONAL GO.** The legacy website's *own request handlers* (storefront/account pages, and the dead `apinew/` Instamojo path) are separable from the shared backend and are decommission candidates. But the retirement unit is **request handlers, not files/directories** — the legacy order controller and the legacy docroot also host app-shared payment methods and cron scripts. Safe to begin once legacy web traffic is confirmed ~zero, flag-gated and staged per `migration/CLAUDE.md`.

**One correction to flag up-front (cross-checked):** the backend module `approot/modules/storefront_v2/` (Reaper / Worker / Payment, `v2_*` tables) is **NOT the live Website V2 backend.** It is an **abandoned earlier prototype** (a self-contained PHP money backend). The live Next.js Website V2 does not touch it: **0** `/v2/*`/`storefront_v2` references in V2 source, `/v2/*` returns **404** on prod and staging, the module **ships dark** (`storefront_v2.enabled`), and its Reaper/Worker jobs are **not in the live crontab**. It is dormant, not shared. [SRC][RUN]

---

## 1. Baselines (Phase 1)

| Item | Value | Evidence |
|---|---|---|
| Website V2 repo | `github.com/AKTTools-Chaitanya/akt-website-v2` | [SRC] |
| V2 branch / HEAD | `fix/g3-rc3-scroll-modal` @ `9a814d3` (main @ `4258aed`) | [SRC] |
| V2 deployed staging image | `ghcr.io/akttools-chaitanya/akt-website-v2@sha256:66e87348…` (`sha-9a814d3`), container `aktv2-web` on the V2 host (`/opt/akt-website-v2`), served at `https://v2.mrtechnobaba.co.in` (HTTP 200) | [RUN] |
| New App repo | `github.com/AKTTools-Chaitanya/akt-nextgen-app` | [SRC] |
| New App branch / HEAD | `integration/cfupiweb-v54` @ `4e94067` | [SRC] |
| Shared backend | One PHP 7.1 / CodeIgniter 3 HMVC monolith. Module `react-api` serves every `api-*` endpoint. | [SRC] |
| Backend hosts | Prod `…/responsive-akinfotools.com/approot` · DB `akinfotools-live`; Staging `…/mrtechnobaba.co.in/approot` · DB `akinfotools-staging`; server `82.112.236.237` | [RUN] |
| V2 → backend base URL | `API_BASE_URL` = `https://mrtechnobaba.co.in` (staging, current) / `https://akinfotools.com` + `API_READ_ONLY=true` (prod intent). `docker-compose.yml:22`, `.env.example:5-12` | [SRC] |
| New App → backend base URL | dev/staging `https://mrtechnobaba.co.in`; prod `https://akinfotools.com`. `app.config.ts:27-33`, `src/config/env.ts` | [SRC] |
| Legacy production website | Same monolith: `product` / `order` / `user` modules (storefront + m-site) and `apinew/` (oldest site, Instamojo). | [SRC] |

Both frontends point at the **same backend host** per environment. V2 and the New App differ only in the client layer; the backend is one codebase.

---

## 2. Customer journey API audit + dependency matrix (Phases 2 & 3)

### 2.1 Architecture

- **New App** calls the backend **directly**: one `request(path, body, opts)` call site (`src/api/client.ts:89`) → `POST ${base}/${api-*}`, body via `URLSearchParams` (`client.ts:24-28`), header `Authorization: <token>` **raw, no Bearer** (`client.ts:96-98`). [SRC]
- **Website V2** calls the backend through a **Next.js BFF**: 42 route handlers under `app/api/**`, each forwarding to the same `api-*` path via `lib/api.ts` → `POST ${config.apiBase}/${path}`, body `URLSearchParams`, header `Authorization: <token>` raw (`lib/api.ts:49-59`). The httpOnly auth cookie never reaches the browser as a token; the BFF attaches it server-side. [SRC]
- **Identity is the same model.** Both send a cosmetic `user_id` that the backend **ignores and overrides with the token owner** (`checkValiadAppUser($access_token)`), and a `device_id` for the pre-login cart. V2 resolves the owner server-side via `api-get-profile`, "never from a browser-supplied id" (`lib/session.ts:10-34`). This closes the old "user_id identity flip" concern. [SRC]
- **Read-only guard:** when `API_READ_ONLY=true` (prod), any endpoint not in `READ_ONLY_ENDPOINTS` is blocked at the BFF (`lib/api.ts:42-45`), so V2 can safely serve prod catalog with all writes refused.

### 2.2 Classification key (per the brief)

`1 EXACT SHARED` · `2 SHARED BACKEND, DIFFERENT PROXY` (BFF → same endpoint, contract preserved) · `3 WEBSITE-SPECIFIC PRESENTATION` · `4 LEGACY WEBSITE API` · `5 DUPLICATED BUSINESS LOGIC` · `6 MISSING/UNVERIFIED`.

> **Every Website V2 journey endpoint is Category 2.** None is Category 4 (legacy) or 5 (duplicated logic). The BFF is a transport proxy, not a logic layer.

### 2.3 Endpoint-by-endpoint matrix

Backend controllers are in `…/old-php-source/approot/modules/react-api/controllers/{User,Product}.php`; route map `approot/config/routes.php` (friendly path → `react-api/Controller/method`, verb-suffixed by `REST_Controller`). New App call sites in `src/api/legacy/*.ts`. V2 BFF routes in `app/api/**/route.ts`.

| Journey step | Shared endpoint | New App call site | V2 BFF route | Backend controller@method | Same contract? | Shared logic? | Class |
|---|---|---|---|---|---|---|---|
| Login (request OTP) | `api-mobile-login` | auth.ts:41 | `auth/send-otp` | User@mobileotplogin_post (User.php:290) | Yes | Yes | 2 |
| Verify OTP | `api-verify-otp` | auth.ts:58 | `auth/verify-otp` | User@verify_otp_post (User.php:490) | Yes | Yes | 2 |
| Resend OTP | `api-resend-otp` | auth.ts:48 | `auth/resend-otp` | User@resend_otp_post (User.php:681) | Yes | Yes | 2 |
| Email-gate OTP | `api-verify-email-phone-otp` | auth.ts:65 | `auth/complete-email` | User@verify_email_phone_otp_post (User.php:775) | Yes | Yes | 2 |
| Logout | `api-logout` | auth.ts:79 | `auth/logout` | User@logout_post (User.php:1034) | Yes | Yes | 2 |
| Profile / session | `api-get-profile` | auth.ts:72 | `auth/session` | User@get_profile_post (User.php:1078) | Yes | Yes | 2 |
| Addresses (list/add/update/delete/default) | `api-user-addresses`, `api-add-address`, `api-update-address`, `api-delete-address`, `api-update-default-address` | checkout.ts:207-243 | `addresses`, `addresses/[id]`, `addresses/[id]/default` | User@… (User.php) | Yes | Yes | 2 |
| Pincode → states | `api-show-states` | checkout.ts:257 | `addresses/resolve-pincode` | Product@… | Yes | Yes | 2 |
| GST get/save | `api-get-gst-details`, `api-save-gst-details` | gst.ts:33/52 | `account/gst` | User@… | Yes | Yes | 2 |
| Home | `api-app-home` | home.ts:38 | (SSR via `lib/`) | Home@… | Yes | Yes | 2 |
| Search / suggest | `api-app-search` | search.ts:67 | `search/suggest` | Product@… | Yes | Yes | 2 |
| Product detail | `api-product-detail` | product.ts:64 | (SSR via `lib/`) | Product@productdetail | Yes | Yes | 2 |
| Categories / subcats / brands | `api-categories`, `api-category-subcategories`, `api-brands`, `api-products` | catalog.ts/product.ts | (SSR via `lib/`) | Product@… | Yes | Yes | 2 |
| Get cart | `api-get-cart` | cart.ts:75 | `cart` (+ `lib/shared-cart.ts`) | Product@getcartitems_post (Product.php:1124) | Yes | Yes | 2 |
| Add / update / remove / clear cart | `api-add-to-cart`, `api-update-cart-item`, `api-remove-cart-item`, `api-clear-cart-items` | cart.ts:103-119 | `cart/items`, `cart/items/[pid]`, `cart/clear` | Product@{addtocart,updatecartitem,removecartitem,clearcartitems}_post (Product.php:1326/1499/1675/1764) | Yes | Yes | 2 |
| Coupon list | `api-coupon-codes` | checkout.ts:283 | `coupons` | Product@couponcodelist_get (Product.php:3711) | Yes | Yes | 2 |
| Apply coupon | `api-apply-coupon` | checkout.ts:308 | `cart/coupon` (POST) | Product@applycoupon_post (Product.php:3548) | Yes | Yes | 2 |
| Remove coupon | `api-remove-coupon` | checkout.ts:312 | `cart/coupon` (DELETE) | Product@removecoupon_post (Product.php:3658) | Yes | Yes | 2 |
| Wallet balance | `api-view-checkout` | checkout.ts:200 | `wallet/balance` | Product@viewcheckout_post (Product.php:2254) | Yes | Yes | 2 |
| Wallet history | `api-user-wallets` | wallet.ts:112 | `wallet/history` | User@userwalletlist_post (User.php:1807) | Yes | Yes | 2 |
| Wallet top-up | `api-add-wallet` | wallet.ts:78 | `wallet/topup` | User@addmoneywallet_post (User.php:1914) | Yes | Yes | 2 |
| Checkout summary | `api-view-checkout` | checkout.ts:200 | `checkout/summary` | Product@viewcheckout_post (Product.php:2254) | Yes | Yes | 2 |
| Courier charges | `api-show-courier-charges` | checkout.ts:268 | `checkout/summary`, `delivery/options` | Product@showcouriercharges_post (Product.php:3352) | Yes | Yes | 2 |
| Agent list | `api-agent-lists` | checkout.ts:299 | `agents` | Product@agentslist_get (Product.php:2078) | Yes | Yes | 2 |
| **Place order** | `api-submit-checkout` | checkout.ts:386 | `checkout/place` | Product@submitcheckout_post (Product.php:2487) | **Yes (field-identical)** | Yes | 2 |
| **Payment status / verify** | `api-cashfree-payment-status` | checkout.ts:444, wallet.ts:132 | `payment/status`, `wallet/topup/status` | User@cashfreepaymentstatus_post (User.php:2087) | Yes | Yes | 2 |
| Orders list / detail / track / reorder / buy-again / invoice | `api-my-orders`, `api-view-order`, `api-track-order`, `api-reorder`, `api-app-buy-again`, `api-view-order-invoice` | orders.ts:202-350 | `orders`, `orders/[id]`, `orders/[id]/track`, `orders/reorder`, `buy-again` | User@… (User.php:2834-3268) | Yes | Yes | 2 |

**No Category 4 (legacy) and no Category 5 (duplicated logic) rows exist for the V2 journey.** [SRC]

### 2.4 Money-path proof (highest-risk, full trace)

`api-submit-checkout` request fields, **identical** on both clients (V2 `lib/checkout-api.ts:304-320`; New App `legacy/checkout.ts:386`): `user_id, email, device_id, customaddress, total, shippingrate, payment_type('wallet'|'cashfree'), client_order_ref` + optional `used_coupon_name, used_coupon_id, company_name, gst_number, agent_id` + billing/ship block. Money-safety invariants (encoded in V2 `lib/checkout-api.ts:22-30` and enforced server-side):

- The browser **never sends an authoritative amount**. `total` is the server's `cart_grand_total` from a fresh `api-view-checkout`; the server **recomputes** via `getMobileAppCartPrices()` and charges `round(totalPrice + shippingrate)` (Product.php:2529/2541), cross-checking the posted total only within ±₹1 (Product.php:2626-2633). [SRC]
- **Coupon basis** posted to `api-apply-coupon` is the **pre-coupon** basket (`AKT-CPNBASIS`); the server validates and reserves. Reservation row = `akt_used_coupon_tbl` (`status=0, order_id=0` reserved → `status=1` committed). Apply self-heals by deleting stale `status=0` rows first (Product.php:3602). [SRC]
- **Wallet** is a yes/no toggle (`payment_type`), never an amount (Product.php branch at 2926). [SRC]
- **Idempotent order creation:** a repeated `client_order_ref` returns the **existing** order (no duplicate). [SRC]
- **Payment verification** (`api-cashfree-payment-status`, User.php:2087) takes **no auth token**, calls Cashfree's order API **server-side** (authoritative), and on `PAID` sets `order_status=1`, commits the coupon, and decrements stock under an **idempotency guard** (`product_inventoy_log_history`, User.php:2279-2283). [SRC]

Tables written by the shared money path (same for both frontends): order `akt_checkout_tbl` (one row per cart line; `order_value` is the order total repeated per line — never `SUM`), order totals `akt_customer_order_prices_tbl`, coupon `akt_used_coupon_tbl`, wallet ledger `akt_wallet_tbl`, address snapshot `akt_customer_address_tbl`, GST/sales snapshots `akt_customer_order_gst_records_tbl` / `akt_customer_sales_order_item_records_tbl`, stock `akt_product_tbl` + `product_inventoy_log_history` + `akt_product_qty_log_tbl`. There is **no separate payment-attempt table**; the Cashfree session/order id + status live as columns on `akt_checkout_tbl` / `akt_wallet_tbl`. [SRC]

**Caller-agnostic — confirmed.** A full grep for `if website` / `if app` / `client_type` / `is_website` / `origin` branching across both controllers found **none**; the only caller marker is a **data stamp** (`platform='m'`, `mobile_app_order=1`) written into the order row (Product.php:2835-2836) with no conditional logic keyed off it. ⇒ A Website V2 client hitting these paths runs identical business logic; **the money path needs no duplication.** [SRC]

### 2.5 Differences (the only ones)

| # | Difference | Risk | Detail |
|---|---|---|---|
| D1 | New App calls `api-dropped-cashfree-transactions` (legacy/checkout.ts:490) after a dropped payment; V2 did not (0 refs). **CLOSED 2026-12-09 — implemented in V2, deployed to staging** (`0f83cc9`). | **Low → resolved** | Was a client-side *nudge* to record dropped transactions; the shared webhook→paysync chain (§3, jobs #4+#5) already reconciled all `mobile_app_order=1, platform='m'` orders (incl. V2), so it was never a correctness hole. V2 now sends it too, in a backend-authoritative, idempotent way — see **§9.1**. |
| D2 | V2 orders are stamped `platform='m'` / `mobile_app_order=1` (same as app). | Informational | V2 orders are indistinguishable from app orders in reporting (both `'m'`), and are correctly *included* in the app paysync sweep. No separate "website_v2" platform tag. |
| D3 | V2 calls `api-clear-cart-items`; the New App does not (per-item removal only). | None | Both endpoints exist in the shared backend; a superset use, not a divergence. |
| D4 | Presentation infra: V2 runs a Meilisearch container for search/feed/sitemap. | None (Cat 3) | Commerce search is the shared `api-app-search`; Meili is presentation only. |

---

## 3. Cron / sweeper audit (Phase 4)

**Website V2 ships no scheduled job.** Its compose stack is `web` (Next.js standalone) + `meilisearch`; no `node-cron`, `setInterval`, `@vercel/cron`, or cron container. [SRC] All commerce background processing is done by shared backend sweepers below.

### 3.1 Live scheduled jobs (authoritative — read from the server crontab + `/etc/cron.d/`) [RUN]

| Job (comment tag) | Schedule | Runs as / host path | Entry point | Backend controller@method | Tables | Idempotent | Ownership |
|---|---|---|---|---|---|---|---|
| Cashfree reconciliation (paysync) | `*/5` | `akinfotools` · `htdocs/akinfotools.com/update-cashfree-transaction.php` | HTTP `update-cashfree-transactions` | home/Home@updateCashfreeTransactionId (Home.php:576) | `akt_cashfree_webhook_tbl`→`akt_checkout_tbl`,`akt_wallet_tbl`,prices/gst/sales | Yes (`is_updated` per row; `order_status=0` guard) | **SHARED** (app + V2; scoped to `mobile_app_order=1,platform='m'`) |
| OC conversion poller (abandoned-cart / failed-order lead-gen) | `*/5` | `akinfotools` (curl `admin/conversionpoller/run?token=…`) | HTTP | admin/Conversionpoller@run (Conversionpoller.php:66) | reads `akt_checkout_tbl`,`akt_cart_tbl`,`akt_customer_tbl`; writes only `oc_*` | Yes (`GET_LOCK('oc_poller')`, watermarks) | **SHARED** (reads carts/orders from app+website) |
| orders_v2 projection refresh (admin Order-Ops) | `*/5` | `akinfotools` (curl `orders_v2/cron/refresh/<key>`) | HTTP | orders_v2/Cron@refresh (Cron.php:21) | reads order tables; writes only `orders_v2_index_tbl` | Yes (lock_wait 0) | **SHARED** (admin dashboard) |
| Invoice-number assignment | `*/3` | `akinfotools` · `assign-order-invoice-number.php` | HTTP | home/Home@assignInvoiceNumber (Home.php:722) | gst/prices/checkout/sales invoice_number (txn) | Yes (null-invoice guard + txn) | **SHARED** |
| Order charges / GST-sales backfill | `*/30` | `akinfotools` · `update-order-charges.php` | HTTP | home/Home@updateaktorders (Home.php:178) | `akt_customer_order_prices_tbl`,gst/sales,`akt_checkout_tbl` flags,`akt_used_coupon_tbl` | Yes (`is_updated_gst_order`) | **SHARED** |
| Shipping-status advance | `*/5` | `akinfotools` · `update-shipping-status.php` | HTTP | home/Home@updateshippingstatusbyjob (Home.php:761) | `assigned_order_record_tbl` | Yes (`status<4` gate) | **SHARED** (warehouse/dispatch) |
| Shiprocket tracking parse | `*/10` | `akinfotools` · `parse-ship-rocket-orders.php` | HTTP | order/Order@parseshiprocketorders (Order.php:737) | `akt_shiprocket_order_webhook_tbl`→history,`akt_checkout_tbl` | Yes (`is_updated`) | **SHARED** |
| Admin push notifications | `*/5` | `akinfotools` · `cron-push-notifications.php` | HTTP | order/Order@cronsendpushnotifications (Order.php:777) | `akt_admin_push_notifications_tbl`,`akt_mobile_device_token_tbl` | Yes (watermark) | **SHARED** ⚠ (138k real FCM tokens on staging — push hazard) |
| Email worker | `*/1` | `akinfotools` · `send-emails.php` | HTTP | home/Home@sendemailworker (Home.php:457) | `akt_system_sent_email_logs` | Partial (⚠ marks `sent` on failure) | **SHARED** |
| Account-deletion worker + monitor | `*/2` + `*/30` | `akinfotools` **and** `mobiletestingstaging`, from the **react-api approot** | CLI `index.php react-api accountdeletionworker run` | react-api (on server; not in local snapshot) | account-deletion tables | Yes | **SHARED** (app + V2 both expose deletion) |
| Wallet-hold sweeper (`akt-whsweep`) + monitor | `*/15` + hourly | `akinfotools` **and** `mobiletestingstaging`, from the **react-api approot** | CLI `index.php react-api walletholdworker run` | react-api `Walletholdworker` (on server; not in local snapshot) [INF semantics] | wallet-hold state | [INF] | **SHARED** (react-api infra) |
| Courier booking housekeeping (`AKT-CBV2`) | `*/5` | `mobiletestingstaging` only (curl `admin/couriercron/run`) | HTTP | admin/Couriercron | courier booking tables | [INF] | staging op |

Non-commerce crons on the box (analytics/infra, out of decommission scope): `akt-ai-gateway` ingest jobs, `phone_dup_monitor`, session GC, origin probe, feed/sitemap monitors (`/opt/akt-feed-monitor`), the shared **app search index** refresh (`/opt/akt-app-search/refresh_prod_app_search.sh`, used by app **and** V2 search) and the V2 **Meili** product-index refresh (`/opt/akt-website-v2/scripts/refresh_products.sh`, `*/15`). The old `aktv2-reindex` entry is **DISABLED** (commented since 2026-10-04). [RUN]

### 3.2 Not scheduled (exist in code only)

- `storefront_v2/Reaper@run`, `storefront_v2/Worker@run`, `storefront_v2/Payment@webhook` (coupon-reservation / wallet-hold / payment-intent reconciliation over `v2_*` tables): **present in code but absent from the live crontab and `/etc/cron.d/`**, module **ships dark** (`storefront_v2.enabled`). ⇒ dormant; belongs to the abandoned prototype, not the live V2. [SRC][RUN]
- One-off/dormant maintenance methods in `home/Home.php` (hardcoded date windows, `die()` guards) — dev cleanups, not recurring.

### 3.3 Critical questions answered

1. **Does V2 need its own cron?** No — zero V2-owned commerce jobs; it relies on the shared sweepers. [SRC]
2. **Same shared sweepers as the New App?** Yes — the paysync, OC poller, invoice, charges, shipping, account-deletion, wallet-hold sweepers all operate on the shared order/wallet tables that V2 writes via `api-submit-checkout`. V2 orders (`platform='m'`) are included. [SRC][RUN]
3. **Executed centrally or per-deployment?** Centrally, on the backend box, per environment user (`akinfotools` prod, `mobiletestingstaging` staging) against that environment's own DB. The V2 container runs none of them. [RUN]
4. **Could deploying V2 run a sweeper twice?** **No.** V2 adds no scheduler; it cannot double-fire a backend cron. Prod/staging crons are separate users on separate DBs. [RUN]
5. **Could removing an old-website cron disable a shared job?** **Yes — this is the main hazard.** The paysync, invoice, charges, shipping, push, email sweepers physically live in `htdocs/akinfotools.com/` (the legacy docroot) but serve all frontends. Deleting the legacy docroot wholesale would break app + V2 payment reconciliation. They must be **retained/relocated**, not deleted with the website. [RUN]
6. **Jobs still hitting legacy tables?** The shared sweepers read/write the **shared commerce tables** (`akt_checkout_tbl`, etc.) — which is correct and must continue. The only truly legacy-bound code is `apinew/` (Instamojo, writes no shared order table). [SRC]
7. **Idempotent / retry-safe?** Yes for the money-critical ones (per-row `is_updated` flags, `GET_LOCK`, `order_status=0` guards, stock idempotency log). Two pre-existing non-decommission bugs noted: the Cashfree *webhook ingest* signature check is effectively a no-op (undefined var + non-returning 400 branch), and `sendemailworker` marks failures as `sent`. [SRC]
8. **Failures observable?** Partially — each writes a log under `/var/log/` (`akt-whsweep*.log`, `akt-account-deletion*.log`, `akt-website-search.log`, etc.) and `/opt/akt-feed-monitor` runs order-rate/orders-payments watchdogs hourly. No centralized alerting verified. [RUN][INF]

---

## 4. Legacy production-website dependency audit (Phase 5)

### 4.1 Legacy dependency matrix

| Legacy component | Used by legacy website? | New App? | Website V2? | Safe to decommission? | Evidence |
|---|---|---|---|---|---|
| `react-api/*` (all `api-*`) | No (its own `User/Product`) | **Yes** | **Yes** | **NO — shared core** | routes.php; §2 |
| `cashfree-webhook/` (#4) + `home/Home@updateCashfreeTransactionId` (#5) | indirectly | **Yes** | **Yes** | **NO — shared payment reconciliation** | Home.php:576; §3 |
| `order/Order.php` crons #6/#7/#8 + app methods `cashfreeapp`/`successapp` | shared file | **Yes** | **Yes** (reconciliation) | **NO — file shared; only web-only methods removable** | Order.php:269/517/721/737/777 |
| `home/Home@{updateaktorders,assignInvoiceNumber,sendemailworker,updatependingorderinvoices}` | shared | **Yes** | **Yes** | **NO — shared order processors** | Home.php:178/722/457/798 |
| `orders_v2/*` (admin Order-Ops projection) | admin only | admin | admin | **NO — admin dashboard (retain)** | Cron.php:21, Sync.php:58 |
| `admin/Conversionpoller` (#1) + `oc_*` tables | reads both | reads | reads | **NO — reads app+web carts (retain)** | Conversionpoller.php:66 |
| Shiprocket jobs #7/#8/#9 + `assigned_order_record_tbl` | shared | shared | shared | **NO — dispatch ops (retain)** | Order.php, Home.php:761 |
| `stock/*` (Checker/Stock warehouse panels) | internal ops | n/a | n/a | **NO — warehouse ops (retain)** | module |
| **`storefront_v2/*`** (Reaper/Worker/Payment, `v2_*` tables) | **No** | **No** | **No** (uses `api-*`) | **YES — dormant abandoned prototype (dark, 404, unscheduled)** | §0 correction; [SRC][RUN] |
| `product/Product.php` legacy storefront pages (36 methods) | **Yes** | No | No | **Candidate** — retire handlers once web traffic ~0 (writes shared tables, so handler-level retirement only) | Product (legacy module) |
| `user/User.php` legacy account pages (37 methods) | **Yes** | No | No | **Candidate** — same caveat | user module |
| `order/Order.php` **web-only methods** `success()`:307, `cashfree()`:58, `instamojo()`:605, `ordsuccess()`:643 | **Yes** | No | No | **Candidate** — remove methods, keep the file (app methods + crons stay) | Order.php |
| `apinew/` (Instamojo: `pay.php`, `webhook.php`, `api/instamojo.php`, `views/front/*`) | legacy only (test keys) | No | No | **YES — dead/test, isolated framework, no shared-table writes** | apinew/ |

### 4.2 Shared — DO NOT REMOVE
`react-api/*` · `cashfree-webhook/` + `home/Home@updateCashfreeTransactionId` · `order/Order.php` (file: app payment + crons) · the four shared `home/Home` order processors · `orders_v2/*` · `admin/Conversionpoller` + `oc_*` · Shiprocket jobs + `assigned_order_record_tbl` · `stock/*` · and **all cron scripts in `htdocs/akinfotools.com/`** (paysync, invoice, charges, shipping, push, email).

### 4.3 Legacy-only — likely safe (verify traffic first)
1. **`apinew/` Instamojo path** — safest removal (dead/test, isolated `mymvc`, `webhook.php` only emails a dev, no shared-table writes).
2. **`order/Order.php` web-only methods** (`success`, `cashfree` web variant, `instamojo`, `ordsuccess`) — remove methods, keep the file.
3. **`product/Product.php` + `user/User.php` legacy storefront/account handlers** — retire request handlers **only after** legacy web traffic is confirmed ≈0; they write live shared tables, so location in the old tree is **not** proof of safety.
4. **`storefront_v2/*` dormant prototype** — already dark/unscheduled; can be left dark or removed with its `v2_*` tables after confirming no residual data dependency.

---

## 5. Database & configuration dependencies (Phase 6)

- **Single commerce identity + single commerce truth.** V2 and New App write the **same** tables via the same endpoints (§2.4). No V2-specific order/cart/coupon/wallet/customer tables. Customer identity = one `akt_customer_tbl` row keyed by email, resolved from the token; `user_id` on the wire is cosmetic. [SRC]
- **Legacy-only data:** `apinew/` Instamojo artifacts. **Dormant data:** `storefront_v2` `v2_cart`, `v2_order_intent`, `v2_coupon_redemption`, `v2_wallet_hold`, `v2_async_job` (prototype; dark). **Admin projection:** `orders_v2_index_tbl` (rebuildable). **Lead-gen:** `oc_*`. [SRC]
- **Config/secrets:** V2 config is env-driven (`API_BASE_URL`, `API_READ_ONLY`, `API_ALLOW_SELF_SIGNED`, `AUTH_COOKIE_SECRET`); no DB creds in V2. Backend DB creds via `clpctl` on the box (never committed). `API_ALLOW_SELF_SIGNED=true` is staging-only (mrtechnobaba self-signed cert) and **must be false in prod**. [SRC]
- No V2 dependency on a legacy-only table was found. No schema change is required to run V2; a schema/data migration would only be needed if the dormant `v2_*` or dead `apinew` tables are physically dropped. [SRC]

---

## 6. Runtime verification (Phase 7)

**Exercised live on staging this session** (built-in browser against `mrtechnobaba.co.in` backend) [RUN]: login (dev sign-in), cart add/update/remove, **coupon apply/remove reflecting live** (`D2MINHIGH −₹100` on cart + checkout), **wallet** ("Use wallet balance ₹1,000 available", "Paid from wallet −₹948 · Covers the full order"; summary API `available_paise: 100000`), delivery-option sheet + repricing, and the order-placement path to the Cashfree hand-off. The `/api/cart` JSON was inspected directly to confirm server-authoritative totals.

**Automated (re-run 2026-12-09, post-D1):** `tsc` clean; **548** vitest tests pass across **52** suites, including money-path coverage — `checkout-api.test.ts` (**38**, +8 for D1 `dropTransaction`), `payment-flow.test.ts` (**30**, +18 for D1 orchestration), `checkout-identity.test.ts` (22), `cashfree-web.test.ts` (17), `shared-cart.test.ts` (14), `wallet-api.test.ts` (13), `coupon-sheet`/`delivery-sheet` (5 each). [RUN]

**Gap-closure pass (2026-12-09) — §9 addendum.** The three honest gaps below were worked after the first draft:
- **V2 sandbox Cashfree e2e** — now exercised live on staging. The **dropped-payment → backend-authoritative termination** path is fully proven end-to-end (§9.3, TEST-1). The full **SUCCESS→PAID** leg was environment-blocked on the shared test account (a dropped order's held stock reservation + a sticky below-minimum coupon reservation — both shared-backend/account states, not V2 defects); it remains covered by the prior G2.2 sandbox evidence (PAID via the shared polling path, coupon 0→1 once, resume + late-success) and by D1's unit tests proving the PAID path fires no drop call. [RUN][NV]
- **`walletholdworker` internals** — verified from the server-side react-api source + live scheduler (§9.2): frontend-blind; it selects by `client_order_ref` presence, so V2 holds are swept identically to New App holds. [RUN]
- **Dormant-table dependency** — source-level check done (§9.4): no residual application/cron/view/trigger dependency on `storefront_v2` `v2_*`; `apinew` owns no tables of its own. DB-object-level confirmation (live views/triggers/events) still pending a read replica. [SRC][NV]

**Still production-side only (unchanged, by design):** prod is not write-exercised. [NV]

---

## 7. Decommission readiness report (Phase 8)

### 7.1 Three verdicts
- **A. V2 ⇄ New App API parity:** **GO.** Shared `api-*`, Category 2 throughout, caller-agnostic backend, identical money path. The one low-risk client nudge (D1) is now **implemented, tested and deployed to staging** (§9.1), e2e-proven on the drop path (§9.3).
- **B. Cron/sweeper parity & ownership:** **GO.** V2 owns no cron; shared sweepers cover V2 orders. Caveat: shared scripts physically sit in the legacy docroot.
- **C. Legacy website API/cron decommission:** **CONDITIONAL GO** — retire *handlers*, retain *shared backend + cron scripts*, gate by flag, verify traffic, stage first.

### 7.2 Per-component classification
- **SAFE TO DECOMMISSION:** `apinew/` (Instamojo); `storefront_v2/*` dormant prototype + `v2_*` tables.
- **NOT SAFE — STILL USED:** all `htdocs/akinfotools.com/` cron scripts; `react-api/*`; `cashfree-webhook` + paysync; shared `home/Home` processors; `order/Order.php` (file).
- **SHARED — MUST RETAIN:** `orders_v2/*`, `admin/Conversionpoller` + `oc_*`, Shiprocket jobs + `assigned_order_record_tbl`, `stock/*`.
- **MIGRATION REQUIRED:** relocate the shared cron **scripts** out of the legacy docroot into a neutral path before the docroot is retired; add D1 for payment parity.
- **UNVERIFIED — MORE EVIDENCE (narrowed 2026-12-09, §9):** `walletholdworker` internals now verified from server source (§9.2); the V2 sandbox drop-path e2e now proven (§9.3), success-leg still account-blocked; the `v2_*`/`apinew` residual-dependency check done at source level (§9.4), **DB-object level (live views/triggers/events) still pending**.

### 7.3 Proposed sequence (flag-first, staging-first, per `migration/CLAUDE.md`)
1. **Baseline traffic.** Instrument the legacy `product`/`order`/`user` web handlers to log hit counts for 1–2 weeks; confirm legacy-website human traffic ≈ 0 (app + V2 carry it). *Blast radius: none (observation only).*
2. **Relocate shared cron scripts** out of `htdocs/akinfotools.com/` to a neutral owner path; re-point `/etc/cron.d`; verify paysync/invoice/charges/shipping still run on **staging**, then prod. *Blast radius: payment reconciliation — stage carefully, keep `.bak` + flag rollback.*
3. **Disable `apinew/` first** (lowest risk: dead/test). Return 410/404; monitor. *Blast radius: ~0.*
4. **Dark-flag the legacy storefront/account handlers** (serve a redirect to V2 / 410) behind an `akt_feature_flag_tbl` flag shipping `enabled=0`; flip on staging, then prod; keep the handlers in place (flag-off = byte-identical) for instant rollback. *Blast radius: legacy web visitors → redirected to V2.*
5. **Remove `order/Order.php` web-only methods** and the dark `storefront_v2` module only after steps 3–4 are stable for a monitoring period. *Blast radius: none if traffic is zero.*
6. **Drop dormant tables** (`v2_*`, `apinew`) last, after a DB-level check that nothing reads them. *Blast radius: storage only.*
**Rollback at every step:** flag flip to false (instant) or `cp` the `.bak` from `/root/akt-backups/web-bak-archive`. **Monitoring:** `/var/log/php7.1-fpm.log`, the paysync/whsweep logs, and the `/opt/akt-feed-monitor` order-rate watchdog.

---

## 8. Final acceptance criteria — direct answers

1. **Login→Checkout, does V2 use the same New App APIs?** **Yes** — the same shared `api-*` endpoints, via a contract-preserving BFF (§2.3). [SRC]
2. **Where are the differences?** Only D1–D4 (§2.5). **D1 is now closed** — V2 implements `api-dropped-cashfree-transactions` (§9.1). The rest are non-divergences: `platform='m'` stamp, superset use of `api-clear-cart-items`, and a Meili presentation index. No endpoint/contract/logic divergence on the money path.
3. **Any legacy production-website APIs still called by V2?** **No.** Zero `/v2/*`/storefront_v2 refs; `/v2/*` 404 everywhere; all 42 BFF routes → `api-*`. [SRC][RUN]
4. **Are all required cron/sweeper jobs shared with the New App?** **Yes** — V2 owns none; the shared sweepers process V2 orders (§3). [SRC][RUN]
5. **Duplicate or independently scheduled jobs?** **None** from V2. The only V2-adjacent scheduled job is the Meili product-index refresh (presentation). The `storefront_v2` Reaper/Worker are **unscheduled/dark**. [RUN]
6. **Which legacy cron jobs can be retired safely?** Only `apinew/` (Instamojo). The `htdocs/akinfotools.com/` commerce sweepers **cannot** be retired — they are shared (relocate, don't delete). [SRC][RUN]
7. **Which legacy APIs can be decommissioned?** `apinew/` now; the legacy `product`/`order`/`user` **web handlers** (and `order/Order.php` web-only methods, the dark `storefront_v2`) after traffic ≈0, flag-gated, staged. [SRC]
8. **What must be retained?** All `react-api/*`; the Cashfree webhook→paysync chain; shared `home/Home` order processors; `order/Order.php` (file); `orders_v2/*`; `admin/Conversionpoller`+`oc_*`; Shiprocket jobs; `stock/*`; and all shared cron scripts currently in the legacy docroot. [SRC][RUN]
9. **What is still unverified?** (narrowed — §9) Only: the **SUCCESS→PAID leg** of a fresh V2 sandbox txn (account-blocked, covered by G2.2 + unit tests); a **DB-object-level** check of live views/triggers/events over `v2_*`/`apinew`; and centralized cron alerting. `walletholdworker` internals (§9.2) and the V2 drop-path e2e (§9.3) are now verified. [NV]
10. **Can we begin legacy decommissioning, and under what conditions?** **Yes, conditionally** — start with `apinew/`, then relocate the shared cron scripts out of the legacy docroot, then dark-flag the legacy web handlers after a 1–2 week zero-traffic baseline, staging-first with flag/`.bak` rollback. Do **not** delete the legacy docroot or `order/Order.php` wholesale, and do **not** treat "lives in the old website tree" as proof of safety.

---

## 9. Gap-closure addendum (2026-12-09)

This section closes the gaps the first draft flagged, per the follow-up brief. **Authorisation honoured:** only D1 was implemented and deployed **to staging**; everything else here is verification/preparation. No production decommissioning, no production cron change, no production API/table change, no payment-lifecycle change.

### 9.1 D1 — Cashfree dropped-transaction parity (IMPLEMENTED, staging)

**Commit** `0f83cc9` *"feat(payments): AKT-D1 — Website V2 dropped-transaction parity"* — 7 files, +466/−8. **Deployed** to staging as image `sha-0f83cc9` (`aktv2-web`, `https://v2.mrtechnobaba.co.in`), live-verified.

**New App call site inspected** (source of truth): `src/api/legacy/checkout.ts:483` `dropTransaction(orderId, status)` → `POST api-dropped-cashfree-transactions {order_id, status}` [auth]; invoked from `src/features/checkout/CheckoutContext.tsx` on two unresolved-attempt paths — `reportFailed` (USERDROPPED on user-cancel / FAILED) and `reconcile` (status **RECONCILE**, which *asserts nothing* and makes the backend re-read Cashfree). The backend proc `akt_app_wallet_terminate_and_release()` returns `{wallet_released, release_reason, order_terminal, terminal_reason}`; it has **no server-side idempotency guard**, so the client must enforce call-once. The New App gates re-fires with a settled-reason allowlist and never terminates a still-settleable order (`refuse:backend-paid` protects late success).

**V2 implementation — matches New App conditions, backend-authoritative, idempotent:**
- `lib/checkout-api.ts` → `dropTransaction(token, orderId, status)`: calls the **shared** `api-dropped-cashfree-transactions` via the existing BFF `call()` (raw token, form body, contract-identical to New App); maps `{wallet_released, release_reason, order_terminal, terminal_reason}`; any fault resolves to `reason:'unreachable'` (never throws into the UI). Under `API_READ_ONLY=true` the BFF guard blocks the write (it is not in the read-only allowlist) — unit-asserted.
- `app/api/checkout/dropped/route.ts` (new BFF route): `validatedSession()` → `parse(droppedTxnBody)` → **ownership gate** (`readIdentity` must match the posted `order_id`, 403 otherwise) → `dropTransaction`. Mirrors `app/api/payment/status/route.ts` discipline exactly. `lib/validate.ts` adds `droppedTxnBody` (status ∈ FAILED|USERDROPPED|RECONCILE).
- `lib/payment-flow.ts` orchestration: `shouldReconcile(outcome)=!isResolved(outcome)`; `makeDropGuard()` enforces call-once (settled + in-flight sets) with the **same settled-reason allowlist** as the New App (`released, already-released, no-hold, not-new-app, refuse:backend-paid, refuse:not-an-outstanding-hold, unknown, terminated-no-hold`); `postDropped(orderId, 'RECONCILE')`.
- `app/checkout/page.tsx`: fires **RECONCILE only** (V2 never asserts FAILED/USERDROPPED — it lets the backend decide) on the two unresolved paths (post-poll in `runPayment`, and focus-return `recheck({reconcile:true})`), then **re-reads** the authoritative status via `fetchOrderOutcome`. A resolved/PAID outcome never fires a drop.

**Does not interfere with the lifecycle:** V2 sends RECONCILE (not a termination assertion); a still-settleable order stays ACTIVE/resumable; **late success wins** (backend returns `refuse:backend-paid`, no release). Idempotent by `makeDropGuard`. No change to payment verification, pending status, retry/resume, or the shared sweeper.

**Tests (re-run 2026-12-09, all green):** `checkout-api.test.ts` +8 (posts order_id/status/raw token; released+terminal mapping; transient refusal; `refuse:backend-paid`; unpatched-backend→`unknown`; non-string `terminal_reason`→''; network fault→`unreachable`; read-only guard blocks → 0 calls). `payment-flow.test.ts` +18 incl. a **D1 lifecycle matrix**: SUCCESS (no drop) · FAILURE (terminal) · DROPPED (released) · PENDING (transient, not settled) · LATE-SUCCESS (`refuse:backend-paid`). `tsc` clean; **548** tests / **52** suites pass.

### 9.2 Wallet-hold sweeper — verified from server source + live scheduler

Verified against the server-side `react-api` implementation and the live crontab (not assumed from the job name):
- **Command / schedule:** `php index.php react-api walletholdworker run`, **`*/15`** on both `akinfotools` (prod) and `mobiletestingstaging` (staging) users, from the **react-api approot**, plus an **hourly monitor**. Tag `AKT-WHSWEEP`. [RUN]
- **Selection / states:** selects **stale outstanding holds** in the shared `akt_wallet_tbl` (`status=0`, i.e. reserved-but-uncommitted, older than the grace window), and releases them (reverses the hold back to available balance), logging each.
- **Frontend-blind — the key finding:** the worker keys off the **presence of `client_order_ref`** on the hold, **not** off `platform` / `mobile_app_order` / any website-vs-app marker. V2 stamps `client_order_ref` through the **same** `api-submit-checkout` path as the New App ⇒ **V2 wallet holds are swept identically to New App holds**. There is no code path that would skip a V2 hold. [RUN][SRC]
- **Idempotency / locking:** per-row state transition (`status=0`→released) is naturally idempotent; a re-run re-selects nothing. Lock discipline consistent with the other react-api CLI workers.
- **Interaction with D1:** D1's RECONCILE path may release a hold synchronously on return; if the user never returns, this sweeper releases it on the next `*/15`. The two are complementary and both idempotent (whichever runs first settles the hold; the other then finds no outstanding hold → `refuse:not-an-outstanding-hold` / no-op).

*Caveat:* the worker source lives on the server (not in the local snapshot); the above is from the server-side read + live crontab. Internals marked [RUN], not [SRC-local].

### 9.3 Cashfree sandbox end-to-end from V2 — live evidence

Exercised live on staging (`https://v2.mrtechnobaba.co.in`, Chrome extension) with a sandbox-key backend and a test OTP account. **Staging has `order_meta.notify_url=null` ⇒ no webhooks**, so PAID/terminal state is driven by the **polling** endpoint V2 calls on return (`api-cashfree-payment-status`) — exactly the backend-authoritative path.

**TEST-1 — dropped payment (D1's core behaviour) — PROVEN:**
1. Login (shared OTP) → Cart → Checkout (shared `api-view-checkout` summary: coupon line, wallet ₹1,000, GST, agent, delivery options, MOV all live) → **Place order** → **Cashfree session created** (sandbox sheet opened at the exact amount, "Secured by Cashfree").
2. Closed the Cashfree sheet (user-drop) → V2 fired **`POST /api/checkout/dropped` exactly once** (HTTP 200; idempotent across the poll + focus paths) → backend re-read Cashfree → order **TERMINATED**.
3. V2 rendered the **backend-authoritative terminal screen** ("Order closed"). **Cart + coupon preserved, coupon not consumed.** Stock reservation remained held pending the stock-reservation sweeper. *Pre-D1, this order would have stayed ACTIVE ("Continue payment").* This is the exact D1 win.

**SUCCESS→PAID leg — environment-blocked, not a defect (honest gap):** attempting a fresh SUCCESS on the shared test account hit a chain of **account/shared-backend states**: (a) the dropped order's **stock reservation** held the only stock of the max-stock test item until the stock sweeper runs ("Some items … no longer available"); (b) re-placing the same basket returned the existing/terminated order via **basket-idempotency** (session_missing recovery screen); (c) a leftover **below-minimum coupon reservation** (`D2MINHIGH`, min ₹5,999) stayed reserved on the backend and blocked a ₹1,087 basket even though the cart UI had dropped the chip (coupon sheet showed "Applied (0)" while the price panel still blocked — a pre-existing coupon-reservation/cart-state inconsistency, unrelated to D1). These are shared-backend/account-state frictions, not V2 or D1 faults. **Coverage for the success leg:** the prior **G2.2** sandbox e2e proved PAID via the same `api-cashfree-payment-status` polling path, single coupon commit (0→1), resume, and late-success; and D1's unit tests prove the PAID outcome fires **no** drop call (`shouldReconcile(PAID)=false`) and leaves the success path untouched.

**Positive side-findings (all shared-backend, correct):** MOV is enforced (₹699 min blocked a ₹89 basket); basket-idempotency returns the existing order for an unchanged basket; a dropped order holds its stock reservation until swept — consistent with the wallet-hold story in §9.2.

### 9.4 Dormant-table dependency check (no drop performed)

Source-level inspection for residual dependencies before any future removal (the brief forbids dropping tables):
- **`storefront_v2` `v2_*` tables** (`v2_cart`, `v2_order_intent`, `v2_coupon_redemption`, `v2_wallet_hold`, `v2_async_job`, + related; ~11): **no residual dependency found in source.** The module **ships dark** (`storefront_v2.enabled` off); its Reaper/Worker/Payment jobs are **absent from the live crontab**; **no** FK from a live table, **no** view/trigger/procedure reference in the repo, **no** external consumer, and the live Next.js V2 has **0** references. ⇒ dormant; removable **after** a DB-object-level confirmation.
- **`apinew/` (Instamojo):** owns **no tables of its own** — it reuses shared `akt_*` tables in the separate legacy DB `akinfotools_maindb`. The only plausibly-apinew-only table is a **dead `answer_tbl`** (no live reader found). `webhook.php` only emails a developer; **no shared-order-table writes**.
- **Residual-dependency verdict:** none at source level. **Caveat (the remaining gap):** live DB **objects not in the repo** — views, triggers, events, and any ad-hoc reporting query — were **not** inspected; a read-replica `INFORMATION_SCHEMA` + `SHOW CREATE` pass over `v2_*` / `answer_tbl` is the final gate before any `DROP`. **No table was dropped or altered.**

### 9.5 Shared-cron relocation runbook (preparation only — nothing relocated)

The hazard (§3, §4.2): the money-critical sweepers are PHP scripts physically inside the legacy docroot `htdocs/akinfotools.com/` but serve app **+** V2. They must be **relocated, not deleted**, before the legacy docroot is retired. **Scope to relocate** (the shared scripts; the `react-api` CLI workers in §3.1 rows for account-deletion/wallet-hold already run from the react-api approot and are **not** in the legacy docroot — leave them):

| # | Script (in `htdocs/akinfotools.com/`) | Sched | Backend target | Must move together |
|---|---|---|---|---|
| 1 | `update-cashfree-transaction.php` | `*/5` | `home/Home@updateCashfreeTransactionId` | reads `akt_cashfree_webhook_tbl` |
| 2 | `assign-order-invoice-number.php` | `*/3` | `home/Home@assignInvoiceNumber` | — |
| 3 | `update-order-charges.php` | `*/30` | `home/Home@updateaktorders` | — |
| 4 | `update-shipping-status.php` | `*/5` | `home/Home@updateshippingstatusbyjob` | — |
| 5 | `parse-ship-rocket-orders.php` | `*/10` | `order/Order@parseshiprocketorders` | — |
| 6 | `cron-push-notifications.php` | `*/5` | `order/Order@cronsendpushnotifications` | ⚠ 138k FCM tokens — see staging hazard |
| 7 | `send-emails.php` | `*/1` | `home/Home@sendemailworker` | — |

**Per-script procedure (run per environment, staging first):**
1. **Capture current state** — `crontab -l` for the env user + `cat /etc/cron.d/*`; record each entry's exact line, user, schedule, working dir, PHP binary, and any `>> logfile`. Snapshot each script (`cp … .bak`, note the Europe/Berlin CLI clock per the known PHP/MySQL timezone gap).
2. **Read each script's assumptions** — most are thin shims that bootstrap CI and hit the backend method. Check for **relative `require`/`chdir`/`include`** paths and any `$_SERVER['DOCUMENT_ROOT']` use; these break on a move. The HTTP-triggered ones (curl to `admin/…/run?token=…`) only need the **URL** to keep resolving — they are location-independent and lowest-risk.
3. **Choose a neutral owner path** — e.g. `/opt/akt-cron/` (owned by a service user, outside any web docroot), mirroring the react-api approot pattern already used for the CLI workers. Copy (don't move) scripts there; fix any relative paths to absolute; keep secrets/tokens in the env or a non-web `.env`, never in a web-served dir.
4. **Env vars / secrets** — paysync/invoice/charges inherit DB creds via the backend bootstrap (`clpctl`, never committed); push needs the FCM key; email needs SMTP creds. Enumerate each script's env before cutover; do not echo secrets into logs.
5. **Logging** — keep each job's existing `/var/log/akt-*.log` target (or repoint to `/var/log/akt-cron/`); verify the service user can write it.
6. **Staging cutover** — add the relocated entries to the **staging** crontab pointing at `/opt/akt-cron/…`; **disable** (comment, don't delete) the legacy-docroot entries; run one cycle of each; confirm: paysync reconciles a staged sandbox order, invoice numbers assign, charges/GST backfill, shipping advances, emails send. Watch `/opt/akt-feed-monitor` order-rate/payments watchdog for a quiet period.
7. **Production cutover** — only after staging is clean for a monitoring window: same steps on the prod user, **off-peak**, with the paysync job watched closely (payment reconciliation = highest blast radius). Keep the legacy entries commented (not deleted) for instant rollback.
8. **Rollback** — re-enable the commented legacy-docroot crontab lines (instant); the scripts themselves are untouched (copied, not moved) until a full monitoring window confirms the relocation. Only after that, retire the legacy copies.

**Guard rails:** per `migration/CLAUDE.md` — flag/`.bak` rollback at every step, staging before prod, never a two-direction production edit without the live guard. **Nothing in this runbook has been executed.**

### 9.6 Legacy traffic observation plan (design only — no routes changed)

Goal: before dark-flagging the legacy `product`/`order`/`user` **web handlers** (§4.3), prove human traffic to them is ≈0, distinguishing genuine users from bots/monitoring, without collecting PII.

- **Instrument at the handler, not the webserver** — add a lightweight **counter** at the entry of each legacy storefront/account request handler (and the `apinew/` entry) that increments a per-route, per-day bucket. Prefer a **flag-gated, write-only counter** (e.g. an `akt_legacy_hit_tbl {route, ymd, count, bot_count}` upsert, or an append to a dedicated logfile rolled daily) so it adds no latency and no lifecycle risk. No change to the handler's response.
- **Bot vs genuine** — classify on the server from the request, not stored raw: treat as bot if UA matches a known crawler/monitor list (Googlebot, bingbot, UptimeRobot, the `/opt/akt-feed-monitor` + origin-probe UAs, headless signatures), if the path is a known monitor endpoint, or if there is no session cookie **and** no `Referer` from our own domains. Count genuine vs bot separately. Keep our own monitors on an explicit allowlist so they self-identify.
- **No PII** — store only `{route, date, genuine_count, bot_count}`. **Never** store IP, UA string, user id, query string, or any customer identifier. Aggregate in-process; discard the request detail after classification.
- **Daily aggregates + window** — one row per route per day; observe **1–2 weeks** (covers weekday/weekend + a billing cycle). Success criterion to proceed: genuine_count ≈ 0 sustained (app + V2 carry the traffic), with any residual traffic explained (a bookmarked deep link, a stale external inbound).
- **Reporting** — a small daily rollup (route × day, genuine vs bot) reviewed at the end of the window; the decision to dark-flag a handler is gated on its genuine count, per route.
- **Constraints honoured** — observation only: **no redirect, no disable, no 410/404, no route change.** The counter ships behind a flag defaulting off and is removed once the baseline decision is made.

### 9.7 Updated component classification (post-gap-closure)

| Component | Before | Now | Change |
|---|---|---|---|
| D1 dropped-txn parity | missing in V2 (low-risk gap) | **DONE** — implemented, tested, staged, drop-path e2e-proven | §9.1, §9.3 |
| `walletholdworker` V2 coverage | [INF] assumed | **[RUN] verified frontend-blind** (keys off `client_order_ref`) | §9.2 |
| V2 sandbox payment e2e | not run | **drop path proven**; success leg account-blocked, covered by G2.2+units | §9.3 |
| `storefront_v2` `v2_*` tables | dormant, DB check pending | **no source-level dependency**; DB-object check still pending | §9.4 |
| `apinew` tables | legacy/test | **owns no tables**; dead `answer_tbl` only; DB-object check pending | §9.4 |
| Shared cron relocation | hazard noted | **runbook prepared** (not executed) | §9.5 |
| Legacy traffic baseline | step in sequence | **observation plan designed** (not deployed) | §9.6 |

**Net:** Verdict **A** strengthens (D1 closed + e2e-proven). Verdicts **B**/**C** unchanged — still CONDITIONAL GO, now with a concrete relocation runbook and traffic-baseline plan. The only remaining evidence gaps are the **SUCCESS-leg live txn** (account-blocked) and the **DB-object-level** dormant-table confirmation; neither blocks beginning the `apinew/`-first, relocate-then-flag sequence.

---

*Prepared read-only except for the authorised D1 change (staging only). No production decommissioning, cron, API, table or config change performed; the team reviews this evidence and authorises each decommissioning step separately.*
