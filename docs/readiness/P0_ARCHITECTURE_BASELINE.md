# P0 — AKT Website V2: Architecture & Implementation Baseline

**Programme:** AKT Website V2 — Complete E2E Architecture, API Parity, Scheduler, Regression, UI & Production-Readiness.
**Phase:** P0 — Repository & Architecture Baseline (read-only discovery; **no code changed**).
**Date:** 2026-12-20.
**Method:** git/deploy/infra inspection + three parallel read-only code sweeps (Website BFF, New-App API surface, backend scheduler/lifecycle).
**Snapshot caveat:** the backend findings come from the local PHP snapshot `migration/old-php-source`, which **drifts from the live server both ways**. Every backend claim marked ⚠️ must be re-verified against the live `react-api` (read-only over SSH) in P1/P2 before it is treated as fact.

---

## 1. Repository & deployment baseline

| | New App (source of truth) | Website V2 (subject) |
|---|---|---|
| Repo | `AKTTools-Chaitanya/akt-nextgen-app` (RN/Expo) | `AKTTools-Chaitanya/akt-website-v2` (Next.js 14 App Router) |
| Branch @ HEAD | `integration/cfupiweb-v54` @ `4e94067` | `main` @ `2bf8e47` |
| `main` | `95a9cb8` (HEAD is **46 commits ahead** — V54 AKT-CFUPIWEB work) | `2bf8e47` (= HEAD = origin/main) |
| Staging deploy | Play internal (V54 RC) | `aktv2-web` container running **`2bf8e47`** (verified live) |
| Open PRs | #73 (sscat_id backend filter, flagged), #72 (Orders V2 + Cashfree-webhook record) | #44–47 (G3 mobile F4/F5/C1/C2), #40 (QA checklist), #34 (sscat indexer) |
| Recent merges | — | #41–43, #48–49 (cart/checkout + mobile parity, 2026-12-10) |
| Tests | Jest, **248** test files; e2e via `AKT_E2E` | Vitest (**76** files / 16 DOM) **+ Playwright** (3 specs: smoke/regression/staging-flows) |

**Staging topology:** two containers — `aktv2-web` (Next.js, GHCR image `ghcr.io/akttools-chaitanya/akt-website-v2:latest`) and `aktv2-meili` (Meilisearch v1.11, **shared with production akinfotools.com — must stay untouched; never reindex**). CI = `lint-and-typecheck → build-and-push (GHCR) → deploy (SSH KVM8)`; the CI deploy job fails on unset SSH secrets **by design** — the real deploy is the manual container-scoped SSH pull/recreate of the `web` service only.

**Config posture (`lib/config.ts`) — confirms the governing rules up front:**
- Backend base `API_BASE_URL` → `mrtechnobaba.co.in` (staging; prod `akinfotools.com`); self-signed TLS allowed only via `API_ALLOW_SELF_SIGNED`.
- *"All backend calls go to the EXISTING react-api — nothing is reimplemented."* (verbatim comment).
- Auth = shared react-api `app_access_token` in httpOnly cookie `akt_app_token`; **`storefront_v2` cookie `akt_v2_auth` is ignored** → the PHP storefront_v2 path is already cut over (rule 4 honoured).
- Safety flags present: `API_READ_ONLY` (refuse writes when pointed at prod), `NEXT_PUBLIC_INDEXABLE` (noindex on staging), `NEXT_PUBLIC_CASHFREE_MODE` (sandbox on staging).

---

## 2. Target architecture & system diagram

```mermaid
flowchart TB
  subgraph Clients
    WEB["Web browser<br/>(mobile / tablet / desktop)"]
    APP["New App<br/>(React Native / Expo)"]
  end

  subgraph WV2["akt-website-v2 (Next.js 14)"]
    SSR["SSR/ISR pages<br/>catalog, PDP, SEO"]
    BFF["BFF /api/* — 42 routes<br/>ALL class B (proxy)"]
    MW["middleware.ts<br/>CSRF: cross-origin /api writes → 403"]
  end

  subgraph BACKEND["Shared backend (PHP CI3 HMVC)"]
    RAPI["react-api / User.php<br/>authoritative commerce API<br/>(~53 api-* endpoints)"]
  end

  subgraph DATA["Shared data"]
    DB[("MySQL<br/>akt_checkout_tbl, akt_wallet_tbl,<br/>akt_used_coupon_tbl, …")]
    MEILI[("Meilisearch v1.11<br/>SHARED w/ prod — do not reindex")]
  end

  subgraph JOBS["Schedulers / workers (backend)"]
    CRON["Legacy curl-cron jobs (Home.php / Order.php):<br/>Cashfree recon, GST/invoice, shipping,<br/>Shiprocket, push, abandoned-cart"]
    OV2["orders_v2 projection (Cron/Sync)"]
    WH["⚠️ react-api wallet-hold worker<br/>(flag app_wallet_hold; NOT in snapshot)"]
    SFV2["storefront_v2 Worker/Reaper<br/>(legacy PHP site — being retired)"]
  end

  subgraph EXT["External"]
    CF["Cashfree<br/>(SANDBOX on staging)"]
    SR["Shiprocket"]
    FCM["FCM push (mobile only)"]
  end

  WEB --> SSR
  WEB --> BFF
  APP -->|api-* POST, Authorization: raw token| RAPI
  SSR -->|catalog reads| RAPI
  BFF -->|same api-* endpoints as the App| RAPI
  BFF -. search .-> MEILI
  SSR -. search .-> MEILI
  RAPI --> DB
  RAPI --> MEILI
  CRON --> DB
  OV2 --> DB
  WH --> DB
  RAPI -->|order_id| CF
  CF -->|webhook| CRON
  CRON --> SR
  CRON --> FCM
  SFV2 -. retired path .-> DB
```

---

## 3. Website BFF / API architecture (42 routes)

**Result: every one of the 42 `app/api/**/route.ts` handlers is a class-B proxy over `react-api`. Zero class-A (pure frontend), zero class-D (new backend business API).** The browser never sends an authoritative price; the backend figure is always re-read or re-posted. Full route→endpoint table in the appendix sweep (kept verbatim in the handover notes).

**Class-E (display-layer) items to carry into the P1 parity audit — none overrides the backend verdict:**
1. `app/api/checkout/summary/route.ts:68` — `grand = round(server grandTotal + server courier charge)`; `walletApplied/payable/held/committed` composed in the BFF from **server inputs** (display money).
2. `app/api/checkout/place/route.ts:86,151` — same local `grand`/`displayPayable`; **mitigated** — the amount posted to `api-submit-checkout` is `totals.grandTotal` and the charged amount is the backend's `order_amount` (`lib/checkout-api.ts:341,395`); local figure is display/fallback only.
3. `app/api/coupons/route.ts:29` + `lib/checkout-api.ts:235 isCouponExpired` — coupon **list** filtered for expiry client-side (duplicates backend `validity_till <= today`); apply-time accept/reject stays backend-owned.
4. `lib/shared-cart.ts:~112` — per-line `line_total`/`mrp` fallback to `unit×qty`/`unit` when the backend omits them (display only).

**Positive controls (cite in the audit):** money invariants enforced in `lib/checkout-api.ts:22-36`; wallet balance is the hold-aware `wallet_amount` from `api-view-checkout` (never summed in-browser); order/payment status is surfaced raw, never mapped to a verdict in the lib; `user_id` is always the token owner's (IDOR guard); display-only helpers (`price.ts`, `stock-truth.ts`, `order-status.ts`, `coupon-offer.ts`) are imported by UI only, never by a route handler.

---

## 4. New App API surface — the source of truth (~53 endpoints)

One HTTP client (`src/api/client.ts`): all `POST` urlencoded on a legacy always-200 envelope; token injected as **raw `Authorization: <token>` (no Bearer)**; SecureStore-persisted session (`akt.session.*`), `api-get-profile` as the verification probe. The Website BFF uses the **same endpoints**, which is the backbone of the parity claim. Domains covered: home, PDP/products, search (`api-app-search`), categories, auth/OTP, cart, checkout/pricing (`api-view-checkout`/`api-submit-checkout`), addresses, GST, shipping/courier, coupons (`api-apply/remove-coupon`), wallet (`api-user-wallets`/`api-add-wallet`), Cashfree (`api-cashfree-payment-status`/`api-dropped-cashfree-transactions`), orders, wishlist, support, account-deletion, notifications. **No dedicated refund/cancel endpoint** (refund is a side effect of `api-dropped-cashfree-transactions`); **no profile-edit endpoint**. Full grouped inventory retained for the P1 matrix.

---

## 5. Auth / session / identity

OTP login (`api-mobile-login` → `api-verify-otp` → optional `api-verify-email-phone-otp`) returns an opaque `app_access_token`. Website stores it in **httpOnly `akt_app_token`**; a separate httpOnly device cookie `akt_device` keys the guest cart; a separate **signed** `akt_checkout_identity` cookie binds the order/`client_order_ref` for idempotency and gates the auth-exempt payment-status endpoint. `validatedSession()` validates via `api-get-profile`, self-heals a dead token but keeps the cookie on a network fault. CSRF: `middleware.ts` refuses cross-origin `/api` writes with 403. This mirrors the App's own token model (same raw-Authorization header, same profile probe).

---

## 6. Scheduler / worker / lifecycle ownership — the key P0 finding

**The current website and the App share one commerce path; the PHP `storefront_v2` worker stack is a *different, retired* system.** Two distinct "v2" lineages were found and must not be conflated:

- **Current website (`akt-website-v2`, Next.js):** creates orders via `api-submit-checkout` (react-api) — the **same endpoint the App uses** — so a website order is written by react-api into the shared `akt_checkout_tbl` and should ride the **same lifecycle as an App order**, processed by the shared legacy curl-crons (which are mostly **order_id-keyed / channel-blind**):

  | Job | File | DB effect | Channel filter |
  |---|---|---|---|
  | Cashfree reconciliation | `home/Home.php:576 updateCashfreeTransactionId()` | payment_status/order_status/transaction_id, wallet status | **⚠️ txn-id back-fill gated `mobile_app_order=1 AND platform='m'` (`:593`)**; other flips order_id-only |
  | GST/sales snapshot | `home/Home.php:178 updateaktorders()` | prices/gst/sales, order_value, used_coupon | none (old `platform='m'` filter commented out `:181`) |
  | Invoice-number | `home/Home.php:722 assignInvoiceNumber()` | invoice_number + records | none (`order_payment_status=1 & empty`) |
  | Shipping-status / Shiprocket | `home/Home.php:761`, `order/Order.php:737` | shipping/shiprocket status | none (order_id) |
  | orders_v2 projection | `orders_v2/Cron.php:21` | `orders_v2_index_tbl` only (tags source A/M/W) | read-all |
  | Abandoned-cart push | `order/Order.php:889` | legacy `akt_cart_tbl` only | **reads legacy cart, not web cart** |

- **`storefront_v2` (PHP) Worker/Reaper** (`storefront_v2/Worker.php`, `Reaper.php`, `Wallet_service.php`): its own `v2_cart / v2_order_intent / v2_wallet_hold / v2_coupon_redemption` lifecycle. This is the **prior PHP storefront the cookie cutover already retired** — **not** the current Next.js site's path. Its risks (CLI-only scheduling with no crontab in the snapshot; log-only sender stubs) are **legacy-retirement risks**, not current-site risks, and are noted only so the retirement is clean.

**⚠️ Named symbols `akt_app_wallet_order_status()`, `terminate_and_release()`, `may_release()`, `release_decision()`, `Walletholdworker.php` are NOT in the snapshot.** Prior work records a react-api wallet-hold worker behind flag `app_wallet_hold` deployed to staging — i.e. it lives in the **live react-api**, which this snapshot predates. P2 must read these from the live server, not the snapshot.

---

## 7. Database & business-logic ownership

- **DB:** one shared MySQL, owned by the backend; both App and Website read/write **only through react-api**. The Next.js site owns **no tables** — only cookies (`akt_app_token`, `akt_device`, `akt_checkout_identity`) and the shared Meili index (hazard: shared with prod). The `v2_*` tables belong to the retired PHP storefront_v2, not the Next.js site.
- **Business logic:** react-api is authoritative for all money, stock, coupon, wallet and order-lifecycle state. The Website BFF composes display, enforces IDOR (token-owner `user_id`), CSRF, and a read-only guard. **No duplicated commerce authority found** (rules 2/3/5 upheld).

---

## 8. Architecture deviations & open questions (feeds P1/P2)

| # | Item | Severity | Where it's resolved |
|---|---|---|---|
| OQ-1 | **How does react-api tag a website-originated order's `platform` / `mobile_app_order`?** Determines whether the `platform='m'` txn-id back-fill (`Home.php:593`) includes web orders. **Verify on live react-api + a live staging order.** | **High** | P2 |
| OQ-2 | Is the live **wallet-hold worker** (`app_wallet_hold`) + its release path actually scheduled on prod, and does it process web orders? (Not in snapshot.) | High | P2 |
| OQ-3 | Could a **dashboard-level Cashfree webhook** land v2 order_ids in the legacy `akt_cashfree_webhook_tbl` sink and race the react-api confirm path? | Medium | P2 |
| D-E1..E4 | Four **display-layer** local computations in the BFF (§3). Confirm each matches the backend figure exactly. | Low | P1 |
| OQ-4 | **No refund/cancel and no profile-edit endpoint** in either client → those website features are not buildable without backend work. | Info | P1/P4 |
| OQ-5 | Ensure the **storefront_v2 retirement** is clean (no residual web traffic to `/v2/*`; relocate, don't delete, any shared cron it still owns). | Medium | P2 |

**No class-D (new business API) and no committed local authoritative value were found** — the headline architecture-compliance result is **green**.

---

## 9. Exit criterion & next phase

**P0 exit criterion — met:** every customer-facing commerce operation has a verified backend source of truth (react-api), and all 42 BFF routes are proxies with no duplicate commerce system. The one material architectural unknown is **channel tagging of website orders in the shared lifecycle (OQ-1)**, which gates the P2 scheduler conclusion.

**Next (P1):** build the complete App↔Website endpoint parity matrix (method/payload/response/side-effects/error-handling) from the two inventories above, and resolve D-E1..E4. The New-App reference is branch `integration/cfupiweb-v54` (46 commits ahead of main).
