# Website V2 vs Live New App — Production-Readiness Audit (Phases 1–6)

**Date:** 2026-12-24 · **Scope:** READ-ONLY. No production code/config/flag/DB/migration/DNS change, no
V2 deploy, no PR merge, no orders/payments, no real-customer testing. · **Branch audited:**
`website_v2@staging/parity-59-60` (HEAD `51933aa`).

**Method.** Repo ground-truth (V2 branch `staging/parity-59-60`, New App `~/Developer/AKT/nextGenApp`),
the project memory store and prior dated read-only production audits by sibling sessions, plus **fresh
unauthenticated read-only HTTP availability probes against production `akinfotools.com` and staging on
2026-12-24** (the sanctioned "direct GET is the authorized read-only method" — no auth, no DB, no writes).
Evidence is tagged **[CONFIRMED]** (verified from code/live this session or a dated prior live audit),
**[INFERENCE]** (reasoned from confirmed facts), **[UNKNOWN]** (needs evidence not gathered read-only).

---

## 0. FIRST DELIVERABLE — the release-gate question

> **"Have we introduced any backend/API change *specifically for Website V2* that could change or break
> existing New App behaviour?"**

### Answer: **NO.** [CONFIRMED]

No V2-specific backend change exists. Website V2 is a **thin Next.js BFF (TypeScript only) over the same
shared New-App `react-api` endpoints**. It owns **zero** backend code and introduces **zero** divergent
server logic. The evidence:

1. **V2 ships no backend.** The `website_v2` repo has **0 tracked `.php` files and 0 backend commits**
   (`git ls-files '*.php'` → 0; `git log --all -- '*.php'` → empty). V2 containers are `web` + `meilisearch`
   only; it runs **no cron**. [CONFIRMED]
2. **V2 calls only shared `api-*` react-api routes.** 63 distinct `api-*` endpoints referenced in `lib/`+`app/`;
   **0 runtime `/v2/*` or `storefront_v2` calls** (the 9 remaining `storefront_v2` mentions are comments).
   One base URL (`API_BASE_URL`). [CONFIRMED this session, current branch]
3. **The parallel V2 money backend (`storefront_v2`) is dead and was never on production.** Fresh probe
   2026-12-24: `GET akinfotools.com/v2/cart` → **CodeIgniter 404** (prod); staging returns storefront_v2's
   own `401` envelope. It ships dark, is in no crontab, and the New App has **0** references to it. [CONFIRMED]
4. **`react-api` is caller-agnostic.** The shared controllers (`Product.php`, `User.php`, `Home.php`,
   `Search.php`) contain **no website-vs-app branch**; both apps hit identical code paths with identical
   payloads/headers. V2 orders are stamped the same `platform='m'` and are distinguished only by the
   order-bound `client_order_ref` `web1-`/`web_` prefix. So V2 cannot fork commerce behaviour. [CONFIRMED —
   DECOMMISSION_READINESS_AUDIT_2026-12-09 + akt-client-order-ref-is-the-newapp-marker]
5. **Every backend change on the shared surface was New-App-driven or security hardening, not V2-authored.**
   The only backend-change artifacts are idempotent patch scripts living in the **New App repo**
   (`nextGenApp/scripts/backend-patches/`): buy-again, support reopen/reply, stock-notify, OTP-resolve,
   name-dedupe, coupon-restore, reorder-lock, cashfree-hold, idempotency. All serve New-App features; **none
   was authored for V2.** V2 reuses the shared ones it needs. [CONFIRMED]
6. **The V2 commits that *look* backend-adjacent are all client/BFF (TypeScript) calling existing shared
   endpoints** — AKT-LATEPAID/AKT-BASKETTERM (`deb0d4a`), AKT-CARTSYNC (`e8fb5c5`), coupon auto-reval,
   PDP viewer, buy-again client. None changed a PHP file. [CONFIRMED]

**Conclusion:** The live New App's backend contract is untouched by V2. The risk that "V2 broke the app" is
**not present**. The real production risks are the reverse direction — **V2 depends on shared endpoints/flags
whose production state must be right** — and they are catalogued below.

---

## 1. API INVENTORY & COMPARISON MATRIX (Phase 1 / Phase 5)

**New App** routes **all** network calls through `src/api/client.ts` → **41 distinct production endpoints,
all deployed and verb-matched** (verified 2026-10-14; `akt-new-app-api-inventory`). **Website V2** uses **63
distinct `api-*`** across 45 BFF routes.

### 1a. Commerce-critical surface — IDENTICAL endpoints (shared, caller-agnostic)
Login/OTP (`api-mobile-login`, `api-resend-otp`, `api-verify-otp`, `api-verify-email-phone-otp`, `api-logout`),
profile (`api-get-profile`), cart (`api-get-cart`, `api-add-to-cart`, `api-update-cart-item`,
`api-remove-cart-item`, `api-clear-cart-items`), checkout/money (`api-view-checkout`, `api-show-courier-charges`,
`api-coupon-codes`, `api-apply-coupon`, `api-remove-coupon`, `api-submit-checkout`,
`api-cashfree-payment-status`, `api-dropped-cashfree-transactions`), wallet (`api-user-wallets`,
`api-add-wallet`), addresses (`api-user-addresses`, `api-add-address`, `api-update-address`,
`api-update-default-address`, `api-delete-address`, `api-show-states`), GST (`api-get-gst-details`,
`api-save-gst-details`), orders (`api-my-orders`, `api-view-order`, `api-view-order-invoice`, `api-track-order`,
`api-reorder`), wishlist, account deletion, support (`api-support-requests`, `api-support-follow-up`),
home/search/PDP (`api-app-home`, `api-app-search`, `api-product-detail`, `api-brands`, `api-categories`).
→ **Class (A) shared production API.** V2 does not duplicate any backend-owned logic on these. [CONFIRMED]

### 1b. Endpoints V2 calls that the New App does NOT (prod-availability scrutiny)
`api-about-us`, `api-privacy-policy`, `api-terms-conditions`, `api-return-policy`,
`api-shipping-payment-policy`, `api-categories-relationship`, `api-sub-categories`, `api-global-search`,
`api-product-review`, `api-clear-cart-items`.
All are **read-only catalogue / CMS / policy / review** endpoints (legacy website surface) plus the token-bound
shared `clear-cart`. **None is a money/order/auth endpoint.** → **Class (C) V2-uses-legacy-read-API** / **(E)
prod-availability unverified** for the five policy/content ones. **Risk: LOW** (content only; cannot affect the
New App). [CONFIRMED set; prod availability of the 5 policy endpoints = UNKNOWN]

### 1c. Endpoints the New App calls that V2 does NOT (New-App-only / N/A to V2)
`api-stock-notify-me` (notify-me — a V2 **parity gap**, not a blocker), `api-store-token` (FCM device-token —
app-only, N/A to web), `api-account-deletion-status` (deletion poll; V2 uses request/confirm). → **Class (D).**
`api-adapter-contracts` is a test/contract artifact, not a live endpoint. [CONFIRMED]

---

## 2. BACKEND CHANGE HISTORY & PRODUCTION DEPLOYMENT PARITY (Phase 2)

**There is no real VCS history for the PHP backend.** The GitHub mirror `akt-website` is a single stale
2026-07-23 commit; `old-php-source` has **0 tracked files**; **production is the source of truth.** Backend
changes are shipped as surgical, checksum-anchored patch scripts (New App repo `scripts/backend-patches/`) run
by a human via runbooks. [CONFIRMED]

| Backend change | Feature / driver | Affects shared logic? | Deployed in prod? | Enabled in prod? | Introduced for V2? |
|---|---|---|---|---|---|
| AKT-IDOR token-binding (~20 sites, `User.php`) | security hardening | yes (identity) | **DEPLOYED** (prod mtime 2026-11-15) | yes | no |
| AKT-OTPRL rate-limit + 5-attempt cap + 30s cooldown + `hash_equals` | OTP security | yes (auth) | **DEPLOYED** (prod) | yes | no |
| AKT-APPIDEM `client_order_ref` idempotency (`Product.php:3201`) | dup-order guard | yes (order create) | **DEPLOYED** | flag `app_order_idempotency=1` | no (V2 reuses; `web1-` refs) |
| Wallet hold/spendable (`app_wallet_hold`, `app_wallet_spendable`, `app_wallet_holdaware_balance`) | New-App money | yes (wallet) | **DEPLOYED** | all `=1` (prod, 2026-12-22) | no |
| AKT-CARTCLR clear-cart-on-PAID (`User.php:2350`, flag `app_cart_clear_on_payment`) | order lifecycle | yes (cart) | **DEPLOYED** | enabled | no (V2 inherits order-level clear) |
| `app_drop_reconcile` reconcile-on-drop | payment recovery | yes | **DEPLOYED** | `=1` (prod, 2026-12-01) | no |
| AKT-OTPRESOLVE empty-verify fix (`otpresolve.php`) | OTP | yes (auth) | **DEPLOYED** 2026-11-15 | yes | no |
| AKT-NAMEDEDUPE (`namededupe.php`) | data hygiene | yes (customer create) | **DEPLOYED** (prod) | yes | no |
| `api-app-home` / `api-app-search` | shared home/search | yes (catalogue) | **DEPLOYED** | `app_home_v1=1`, `app_search_v1=1` | no (V2 adopted the shared ones) |
| **`api-app-buy-again` (`buyagain.php`+`buyagain_paging.php`)** | Buy Again / Order Again | additive (new route) | **NOT DEPLOYED** (prod 404, 2026-12-24) | n/a | no (New-App feature; V2 shares) |
| **`api-support-reopen` (`suppreopen.php`)** | support reopen | additive (new route) | **NOT DEPLOYED** (prod 404, 2026-12-24) | n/a | no |
| Stock-notify (`notify*.php`) | New-App notify-me | additive | **UNKNOWN** | — | no (V2 doesn't use) |
| `storefront_v2` (`/v2/*`, `v2_*` tables) | abandoned V2 prototype | isolated (own tables) | **NEVER on prod** (404, 2026-12-24) | dark | yes, but dead/removed from V2 runtime |

**Deployment classes:** DEPLOYED+ENABLED = the whole shared commerce/auth/wallet/idempotency surface.
**NOT DEPLOYED** = `api-app-buy-again`, `api-support-reopen` (both staging-only). **NEVER REQUIRED on prod** =
`storefront_v2`. **UNKNOWN** = stock-notify patches, the 5 V2-only policy endpoints.

---

## 3. NEW APP IMPACT & BACKWARD-COMPATIBILITY (Phase 3)

Because `react-api` is caller-agnostic and V2 added no PHP, **no V2 action changes a code path the New App does
not already execute.** Impact of V2 *existing and exercising the shared API*:

| Shared mechanism V2 exercises | New App impact | Why |
|---|---|---|
| Cart add/update/remove/clear | **NONE** | V2 forwards raw token; identity token-bound (AKT-IDOR); body `user_id`/`device_id` dropped server-side |
| Checkout view/submit, coupon, wallet, courier | **NONE** | identical endpoints, server-owned money; `total` guarded ±₹1; coupon basis = pre-coupon; wallet net `settled−reserved` |
| `api-submit-checkout` idempotency | **NONE** | V2 mints `web1-`/`web_` refs → disjoint namespace from `app*-`; same AKT-APPIDEM arm |
| `api-dropped-cashfree-transactions` (D2/BASKETTERM) | **NONE** | V2 calls the **existing** gated drop endpoint; gate unchanged (refuse unless pre-state `none`) |
| AKT-CARTCLR clear-on-PAID | **NONE** (shared by design) | order-level clear already fires for app orders; V2 orders behave identically |
| Wallet concurrent holds | **shared exposure, not V2-introduced** | both apps can reach two active holds on a changed basket; backend sweeper releases gateway-verified only; ledger money-safe |

**Backward compatibility: PASS.** No request param added/removed, no response field changed, no validation/auth
altered by V2. The New App's 41 endpoints are byte-for-byte the same contracts. [CONFIRMED / INFERENCE on the
"no change" since V2 shipped no PHP]

**One shared backend bug to note (NOT V2-caused, affects both):** prod `Product.php:4107` wallet routing uses
GROSS `getCustomerWallet()` vs staging's NET `:4322`; backstopped money-safe by the AKT-WSPEND re-guard. Optional
cleanup only. [CONFIRMED 2026-12-22 WALLET_PRODUCTION_AUDIT]

---

## 4. DB / FEATURE-FLAG / CONFIG (Phase 4)

- **No V2-specific schema.** `client_order_ref` column and all `akt_*` tables are shared and already in prod.
  `v2_*` tables exist on staging only and are untouched by the (removed) V2 runtime. [CONFIRMED]
- **Production flags, last verified live 2026-12-01 / 2026-12-22:** `app_order_idempotency=1`,
  `app_drop_reconcile=1`, `app_payment_level=0`, `app_wallet_spendable=1`, `app_wallet_hold=1`,
  `app_wallet_holdaware_balance=1`, `app_home_v1=1`, `app_search_v1=1`, `cashfree_webhook_sig_enforce=1`.
  Flag-OFF behaviour is fail-safe (degrades to pre-flag order-level behaviour). [CONFIRMED — dates attached]
- **`feature_flag()` APCu cache key is unscoped** — safe only because APCu is not installed on php7.1; if ever
  installed, staging flags could leak into prod. Pre-existing hazard, scope the key first. [CONFIRMED hazard]
- **Buy-again home rail is not enabled in prod:** live `api-app-home` 2026-12-24 shows **13 sections, no
  `buy_again` row** — so even once the endpoint ships, the Home rail needs one admin row (and the prod
  `Apphome_model.php` omits `max_items` for app-owned sections). [CONFIRMED live]

---

## 5. API CONTRACT & PRODUCTION COMPATIBILITY (Phase 5)

- Auth header is **RAW `Authorization: <token>` (NO `Bearer`)**; `validateToken()` is never called — the token
  is an opaque DB-backed bearer, rotated on login, blanked on logout. V2 matches this exactly. [CONFIRMED]
- Money invariants V2 honours and the backend enforces: `total` guarded ±₹1 (MOV enforced); coupon apply posts
  `couponBasis` = pre-coupon `round(taxable+gst)`; wallet is a yes/no toggle, balance server-only; client NEVER
  declares PAID — only `api-cashfree-payment-status` does. [CONFIRMED]
- V2 is **not duplicating** any backend-owned logic — confirmed by the caller-agnostic controllers + 0 `/v2/*`.
- **Production availability re-confirmed live 2026-12-24:** `api-app-search` 200; `api-app-home` 200 (13
  sections); `api-app-buy-again` **404**; `api-support-reopen` **404**; `/v2/cart` **404**. [CONFIRMED]

---

## 6. GAP REGISTER & PRIORITISED BLOCKERS (Phase 6)

### CONFIRMED FACTS
- V2 introduced no backend/API change and cannot break the New App via a shared change. (§0)
- V2's commerce surface = the New App's shared endpoints, caller-agnostic. (§1a, §0.4)
- `storefront_v2` is dead and never on prod; removed from V2 runtime. (§0.3)
- Production shared commerce/auth/wallet/idempotency surface is DEPLOYED and ENABLED with fail-safe flags. (§4)

### P0 — payment/order/stock/wallet/auth integrity
- **None introduced by V2.** No V2-caused P0. The shared wallet-routing divergence (`Product.php:4107`, prod)
  is money-safe via AKT-WSPEND and is a pre-existing optional cleanup, **not a launch blocker**. [CONFIRMED]

### P1 — purchase journey / required backend feature not deployed
- **P1-A — `api-app-buy-again` is NOT on production (404 today).** V2 "Order Again" rail + `/account/buy-again`
  break against prod until the New App's `buyagain.php`+`buyagain_paging.php` patch is deployed by a human
  (runbook: `nextGenApp/scripts/backend-patches/BUY-AGAIN-PROD-DEPLOY.md`). New App impact of deploying =
  **additive/none**. Also requires one `akt_app_home_section_tbl` row to light the rail. [CONFIRMED]
- **P1-B — `api-support-reopen` is NOT on production (404 today).** V2 support "reopen" breaks against prod;
  deploy `suppreopen.php`. `api-support-requests` + `api-support-follow-up` ARE live. [CONFIRMED]
- **P1-C — Cashfree Web payment leg is the one true unverified commerce step.** Non-payment commerce
  (cart→submit) is READY; the Web-SDK success/decline/UPI-return verdict map needs ONE human-driven sandbox
  pass before the V2 payment client is finalized. (Out of this read-only scope; Phase 7+.) [CONFIRMED prior]

### P2 — functional/UX gaps (not money)
- **P2-A — Wallet-only V2 orders never complete in the UI** (backend marks PAID; V2 assumes an online leg and
  stalls; GA4 `purchase` never fires; no double-order). **V2-frontend fix only.** [CONFIRMED]
- **P2-B — Empty-query browse returns an empty store** (ED-1: `/search` no-q and `?sort=` with no category →
  "No products found"; several footer links dead-end). Product/UX decision. [CONFIRMED]
- **P2-C — Buy-again per-card meta / MOQ stepper for bundle products** — cross-site stepper defect for
  `jump>1` products (its own task). [CONFIRMED]

### P3 — polish / parity
- `api-stock-notify-me` not wired in V2 (notify-me parity). WebOTP auto-read inactive (needs a DLT-registered
  SMS template with the `@host #otp` line — provider/DLT work, clean fallback to manual today). Next.js 14.x is
  **EOL** — upgrade to 15.5.x is a standing security requirement (not a launch blocker). [CONFIRMED]

### INFERENCES
- Deploying buy-again/support-reopen to prod is New-App-safe because both are additive new routes the shipped
  app already tolerates when absent (fail-safe) and will simply start using. [INFERENCE from additive design]

### UNKNOWN — MISSING EVIDENCE (read-only gaps)
- Production availability of the 5 V2-only policy/content endpoints (`api-privacy-policy`, `api-terms-conditions`,
  `api-return-policy`, `api-shipping-payment-policy`, `api-about-us`) — not probed; LOW risk (content only).
- Whether stock-notify (`notify*.php`) patches are on prod — N/A to V2.
- Cashfree Web-SDK success/decline/UPI result shapes (P1-C) — needs a human sandbox pass (Phase 7+).

---

## Smallest safe remediation per blocker
- **P1-A/B:** human runs the existing idempotent, self-guarding backend patch scripts against prod (diff-first,
  back up outside web root, `php7.1 -l`, staging-proven). No V2 or New App code change needed. Then add the
  `buy_again` home-section row (P1-A only).
- **P1-C:** one human-driven Cashfree **sandbox** Web-SDK pass to capture the verdict map, then finalize the V2
  payment client. No backend change.
- **P2-A/B:** V2-frontend-only changes; no backend/API change.

**Nothing in this audit requires modifying a shared API to make V2 work.**
