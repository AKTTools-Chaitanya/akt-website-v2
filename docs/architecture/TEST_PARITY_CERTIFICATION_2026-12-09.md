# AKT Website V2 — New App Test-Parity & Regression Certification

**Date:** 2026-12-09 · **Status:** ✅ **Phase 1 complete (inventory + mapping).** Execution/adaptation (Phase 2) awaits go-ahead.
*(Housekeeping: `lib/__tests__/` has two editor-copy files — `chrome.test 2.ts`, `account-deletion-teardown.test 2.ts` — skipped by vitest's glob, not in the 548; delete in Phase 2.)*
**Scope:** Establish whether Website V2 has equivalent-or-stronger automated coverage and reliability vs the New App (`akt-nextgen-app`), for every applicable customer journey and business rule. Discovery + mapping first; then safe execution (staging + Cashfree sandbox only); then V2-specific adaptations. No production writes, no deploy, no merge without approval.

Evidence classes: **[SRC]** from source · **[RUN]** from a live run · **[INF]** inferred · **[NV]** not verified.

---

## 1. Baseline inventory (item 1) — COMPLETE

### 1.1 Side-by-side

| Dimension | New App (`akt-nextgen-app`) | Website V2 (`akt-website-v2`) |
|---|---|---|
| Runner | **Jest** `~29.7.0`, preset **`jest-expo` `~57.0.5`** | **vitest** `2.1.9`, `environment: 'node'` |
| Component testing lib | **`@testing-library/react-native` `^14`** (172 files render) | **none** — no testing-library / jsdom |
| Browser E2E framework | **none** (no detox/maestro/playwright) | **none** (no playwright/cypress) |
| HTTP e2e | **7 files** `test/e2e/*` — node-level HTTP contract vs staging/prod, gated `AKT_E2E=1` | **none** |
| Config | `package.json` `"jest"` block (preset `jest-expo`, `roots: src+test`) | `vitest.config.ts` (node env, `@/*` alias) |
| **Test files** | **248** | **52** (all in `lib/__tests__/`) |
| **Test cases** | **~3,090 raw `it/test`** (+~130 from `.each` → **≈3,220 effective**) | **548** |
| Distribution | 169 component/UI · 65 unit · 7 integration/contract · 7 e2e | 548 node-env unit/contract/logic · 0 component · 0 browser/e2e |
| Coverage config/report | **none** (no `collectCoverage`/thresholds/`coverage/`) | **none** (no `@vitest/coverage-*`) |
| Lint | eslint via `lint` script | **no eslint configured** (gates = tsc + vitest) |
| Skipped/only/todo | **7 `.skip`** — all the e2e env-gate idiom (`enabled ? describe : describe.skip`); 0 `.only`/`.todo`/`xit` | **0** — clean |
| **Baseline result** | `jest --listTests` → **248 suites** discovered (full run skipped by design: jest-expo, ~3,090 cases > budget) [RUN] | `vitest run` → **548 pass / 52 suites**; `tsc --noEmit` clean; `next build` → see §5 [RUN] |

**"3,000+" verified:** confirmed — 3,090 raw `it/test`, ≈3,220 effective. But **not all applicable to a web client** (see §2): ~172 New App files are React-Native component/navigation/native-module tests. The **reusable backend-contract layer is ~69 files + 7 HTTP-e2e**.

### 1.2 New App coverage-area split (shared-contract vs RN-specific) [SRC]

Over the 241 non-e2e files: **69 shared-contract (reusable)** / **172 RN-specific**. The reusable core concentrates in `src/api/__tests__/` (service/adapter/contract), `src/api/domain/__tests__/` (coupon, bestOffer) and pure-logic `src/lib/__tests__/` (gst, payment classification, cashfree). The 7 `test/e2e/` suites are 100% shared-backend HTTP contract. The large RN areas — checkout (36), home/PDP (49), cart (7) — are render/navigation/native tests that do **not** transfer, though the service/adapter assertions beneath those screens do.

### 1.3 Website V2 area coverage (what the 548 already assert) [SRC]

All node-env (logic/contract), no render. By area: auth/OTP/session (`auth-api`, `otp`, `session`, `email-gate`, `login-success`, `middleware`, `session-identity-cleanup`, `auth-notice`, `auth-profile-result`); catalog/home/search/SEO (`catalog-nav`, `collections`, `home-section-kinds`, `home-seeall`, `empty-browse`, `routes`, `url-helpers`, `seo-overrides`, `seo-schema`, `sitemap`, `legal-pages`); cart (`shared-cart`, `basket-signature`, `stock-truth`); coupon (`coupon-offer`, `coupon-sheet`); wallet (`wallet-api`, `wallet-domain`); checkout/payment (`checkout-api`, `checkout-gate`, `checkout-identity`, `payment-flow`, `cashfree-web`, `delivery-sheet`); orders (`order-detail`); addresses/GST (`address-validation`, `addresses-api`, `gst-client`, `gst-domain`); account-deletion (5), support (3), wishlist (1); infra (`analytics`, `gtm`, `queue`, `scroll-lock`, `chrome`).

**Headline gap:** V2 has **zero** automated component-render, SSR/hydration, browser-behaviour, or E2E coverage. Everything browser-level is currently verified manually.

---

## 2. New App → Website V2 test mapping (item 2) [SRC]

Traceable A/B/C/D classification from a two-agent cross-reference (every New App shared-contract file read; every cited V2 file read to confirm, not assumed from name).

### 2.A Directly reusable — shared backend-contract / business-rule tests

The New App's **~69 shared-contract files** are the reusable target. The large majority are **already covered** by an equivalent V2 `lib/__tests__` assertion (V2 re-implemented them for its BFF). Representative per-file mapping:

| New App file (`src/…`) | Asserts | V2 equivalent | Status |
|---|---|---|---|
| `api/__tests__/checkout.money.test.ts` | sub=grand=round(taxable+gst−coupon); pre-coupon itemsTotal; MOV; frozen confirmed amount | `checkout-api.test.ts` (couponBasis, itemsTotal, MOV), `order-detail` | **A-covered** |
| `api/__tests__/paymentClassification.test.ts` | backend sole PAID authority; absent order_reponse=unresolved; EXPIRED not terminal; pending≠failed | `payment-flow.test.ts` (classifyOrderOutcome), `checkout-api` (pickOrderStatus) | **A-covered** (in-flight 2nd-sheet guard thinner → gap #4) |
| `api/__tests__/riskyEndpoints.contract.test.ts` | 10 un-replayable endpoints; dropped-cashfree strict-true mapping; submit already-paid=success | `checkout-api.test.ts` (submitCheckout, paymentStatus, dropTransaction) | **A-covered** (payment subset); `reorder`/`stock-notify-me` = gap |
| `api/__tests__/orderRefBuildTag.test.ts` | order ref = idempotency key, ≤64, unique | `checkout-identity.test.ts` (newOrderRef) | **A-covered** |
| `api/__tests__/resumeEligibility.test.ts` | resume gate: unpaid lane only, expiry boundary, blocked wording, fail-closed | `checkout-identity.test.ts` (resolveIdentity — *different* model) | **A-gap (#1)** |
| `api/__tests__/orders.service.test.ts` | page past broken `total_pages`; tracking scan | `order-detail.test.ts` (tracking only) | **A-gap (#2)** — list pagination unported |
| `api/__tests__/orders.adapter.test.ts` | lanes/stages 0–4; two money decomps never summed; never "Delivered" | `order-detail.test.ts` (mapOrderDetail, mapTracking) | **A-covered** |
| `api/__tests__/account.service.test.ts` | deletion wire: blocked vs fault, `details:[]`, idempotent confirm | `account-deletion-api/-domain.test.ts` | **A-covered** |
| `api/__tests__/wishlist.adapter.test.ts` | row→summary, double-nested, add/remove by product_id, cap verbatim | `wishlist-api.test.ts` | **A-covered** |
| `api/__tests__/auth.service.test.ts` + `auth.adapters.test.ts` | OTP send/resend/verify codes; phone normalise; session never mutates token | `auth-api.test.ts`, `otp.test.ts`, `auth-profile-result.test.ts` | **A-covered** |
| `api/__tests__/client.test.ts` + `errors.test.ts` | centralised transport (NETWORK/TIMEOUT/SERVER, HTML-db-error→SERVER, unauth hook); message→code table | per-endpoint pieces across `checkout-api`/`auth-api`/`wallet-api`/… | **A-gap (#5)** — not centralised in V2 |
| `api/__tests__/requestDeadline.test.ts` | body-deadline timeout (prod checkout-hang fix) | — | **A-gap (#6)** |
| `api/__tests__/catalog.adapter/service.test.ts` | tree map, merchandiser order, img join, no-auth | `catalog-nav.test.ts` | **A-covered** |
| `api/__tests__/home.adapter/service.test.ts` | section kinds; OOS-first; IST→UTC; reject non-http hero | `home-section-kinds.test.ts`, `home-seeall.test.ts` | **A-covered** (availability-precedence + hero sanitisation = gap) |
| `api/__tests__/campaignDisplay.test.ts` | campaign effective-price parity across 4 surfaces; zero/neg refused | `home-section-kinds` (toProduct, partial) | **A-gap (#3)** |
| `api/__tests__/walletLedgerLabels.test.ts` | released hold "Not charged" ≠ refunded | `wallet-domain.test.ts` ("ported from New App") | **A-covered** |
| `api/domain/__tests__/coupon.test.ts` + `bestOffer.test.ts` | expiry `<=`, selectable, never name a spent coupon, best-offer ranking | `checkout-api` (isCouponExpired), `coupon-offer.test.ts`, `coupon-sheet.test.ts` | **A-covered** |
| `lib/__tests__/gst.test.ts` | GSTIN pattern identical to server; pair rule; tail mask | `gst-domain.test.ts`, `gst-client.test.ts` | **A-covered** |
| `lib/__tests__/stockTruth.test.ts` + `addressValidation.test.ts` | OOS-refusal wording + TTL; address field rules + pincode gate | `stock-truth.test.ts`, `address-validation.test.ts` | **A-covered** |
| `lib/__tests__/cashfree.test.ts` | "SDK result advisory, backend decides PAID" (+ RN AppState machinery) | `cashfree-web.test.ts` (shared principle) | **A-covered principle** (RN machinery = D) |
| `lib/__tests__/{cfSheet,cfDiagSink,checkoutDiag}.test.ts` | native liveness / device diag sinks | — | **D (RN device)** |
| `config/__tests__/env.test.ts` | host-guard, prod validated both directions | — (different config model) | **A-gap (#7, low)** |

**A summary:** of ~69 reusable New App contract files, V2 **already covers the substantial majority**. The concrete **A-gap port list (money-ranked):**
1. **`resumeEligibility`** — resume lane/expiry/blocked rules (highest: wrong resume can re-charge or strand a payable order).
2. **`reorder` + `orders.service` pagination** — reorder restore/coupon-removed, and orders hidden past page 1 (broken `total_pages`).
3. **`campaignDisplay`** — campaign effective-price parity across surfaces + zero/negative-price refusal.
4. **`paymentClassification` in-flight guard** — explicit `attempt=in-flight` second-sheet refusal (double-payment guard; partly mitigated by `makeDropGuard`).
5. **`client` + `errors`** — centralised transport + message→code classification.
6. **`requestDeadline`** — body-timeout (prod checkout-hang fix) on web.
7. Lower: `home.adapter` availability-precedence + hero sanitisation; `product.rich`; `productByIds`; `env`; money-format.

### 2.B Reusable with adaptation — same business behaviour, RN → web form

RN component/behaviour tests whose **business rule is platform-agnostic** and must also hold in V2, re-expressed as a web test (testing-library/react component or Playwright). Largest clusters:

| New App cluster | Behaviour to preserve | V2 web form needed |
|---|---|---|
| checkout coupon (couponBasis, remove, tabs, sheet, reselect) | reservation lifecycle across navigation | coupon-sheet **component** (logic already in `checkout-api`/`coupon-*`) |
| checkout wallet rows (reviewWalletRow, walletResume, walletDropRetry) | committed payable survives zero balance (H2); drop-retry single-flight | NEW unit-logic + wallet-row component |
| checkout summary (cartReview, priceFallback, amountParity, savings) | one server read on entry; stale-price caught; **gateway-holds-old-amount → refuse sheet** | NEW unit-logic (amountParity) + checkout component |
| cart (stepper optimistic, breakup, invalidate-checkout, offline) | optimistic + rollback; cart edit invalidates totals; offline state | cart component + `navigator.onLine` logic |
| orders resume/reorder (resumePayment, unifiedContinue, cartSameness, restoreCart) | resume SAME order/session; identical basket never re-posted; stock clamp | NEW logic + Playwright resume-from-Orders |
| home/PDP/catalog/search behaviour | section routing; recently-viewed (localStorage); PDP add→stepper/stock/notify; suggest/filter | testing-library components + Playwright browse |
| auth OTP/email UI | resend countdown, cell input, paste, email-gate resume | login/OTP **component** + Playwright |
| account wallet/address/delete UI | top-up flow, one-default rule, typed-DELETE+OTP teardown | components (logic strong in `wallet-api`/`addresses-api`/`account-deletion-*`) |

### 2.C Website-specific tests required (no New App source — net-new for web)

Per item 2C, these have no mobile analogue and must be authored for V2:
- **Responsive** desktop/tablet/mobile layout (320–1920).
- **Browser refresh & session restoration** (cookie→SSR auth on hard reload).
- **OTP login / WebOTP** (manual entry today; WebOTP is a separate opt-in mechanism).
- **Cookies, auth, logout** (httpOnly signed cookie, CSRF).
- **Browser back/forward** navigation + history guards (`popstate`/`beforeunload`).
- **Multiple tabs / session consistency** (`storage` events: cart sync, logout propagation, identity isolation).
- **Cart persistence & synchronization** across reload/tabs.
- **Checkout refresh & stale-price protection** (re-read on mount; amountParity).
- **Cashfree browser checkout & interrupted payment** (real SDK modal/redirect).
- **Focus/visibility-return & payment reconciliation** (`visibilitychange` re-poll).
- **Browser network interruption & recovery.**
- **SSR, hydration & navigation** (no hydration mismatch; server-authoritative totals on screen).
- **SEO-critical routes & metadata** — *partially present already*: `routes`, `middleware`, `sitemap`, `seo-schema`, `seo-overrides`, `url-helpers` (V2-only coverage the New App lacks).

### 2.D Not applicable — genuinely no web equivalent (reasons given)

| New App test | Reason not portable |
|---|---|
| `otpRetriever`, `otpPrearm`, `extractOtp`, `otpHashDiagnostic` | Android **SMS Retriever API** + DLT template app-hash — no browser analogue (WebOTP is a different mechanism; AKT web uses manual entry) |
| `voiceSearch*`, `cameraSearch`, `ocr` | native speech-recognition / camera / ML-Kit device APIs — out of web scope |
| `cashfree` AppState/watchdog/liveness/refront, `cfSheet` | RN native Cashfree SDK + app-backgrounding; web uses the hosted JS SDK (one modal instance) |
| `cfDiagSink`, `checkoutDiag` | device release-build logcat diagnostics — not a shared backend contract |
| `backGuard`, `verifySeal`, `statusReturn`, `checkoutExit`, `deleteAccountBack`, `pdpImageViewer` back | RN **hardware Back** / nav-stack reset — web analogue is a *different* `popstate`/history test (→ authored under 2.C), not a port |
| `downloadInvoice` (native share sheet), `imageZoom` (pinch/pan gesture) | Expo Sharing / RN gesture-handler — web uses a normal download + CSS/pointer zoom |
| `api-store-token` (FCM push) | mobile push registration — no web equivalent in scope |
| `homePerf*` mount-timing | RN render-timing instrumentation |

**Not silently discarded:** every D item's underlying *customer outcome* (if any) is either covered elsewhere (e.g. OTP entry via `otp.test.ts`) or re-authored as a web-native test under 2.C.

---

## 3. Critical commerce journey coverage (item 3) [SRC]

Matrix: New App tests × V2 `lib/__tests__` coverage (confirmed by reading) × the gap, with browser-level gaps called out.

| # | Journey | V2 logic coverage (today) | Gap (esp. browser-level) |
|---|---|---|---|
| 1 | Login/OTP/resend/logout/session-expiry | **Strong** — `auth-api`, `otp`, `session`, `auth-profile-result`, `email-gate`, `session-identity-cleanup`, `auth-notice`, `login-success` | No login/OTP **component** (cell input, resend countdown, paste); no refresh/session-restore (cookie→SSR) test; no multi-tab logout propagation |
| 2 | Home/categories/search/PDP | Data-map only — `home-section-kinds`, `home-seeall`, `collections`, `catalog-nav`, `empty-browse`, `middleware`, `seo-*`, `sitemap`, `url-helpers` | **No SSR/hydration render** for Home/listing/PDP; no suggest-as-you-type, filter-panel, PDP gallery/stock component |
| 3 | Add/update/remove/clear cart | `shared-cart`, `queue` | No cart-page component / optimistic stepper + rollback; no explicit clear-cart; no browser e2e |
| 4 | Cart sync/pricing/stock | `shared-cart`, `basket-signature`, `stock-truth`, `queue` | No cross-tab cart sync (storage events); no live stock-pill component; pricing never rendered in a browser test |
| 5 | Coupon list/apply/remove/reserve/consume | `checkout-api` (posts couponBasis + reservation id), `coupon-offer`, `coupon-sheet` | No coupon-sheet **component**; reservation lifecycle across navigation (reselect/drop) not browser-tested |
| 6 | Wallet balance/hold/settle/release | `wallet-api` (hold-aware), `wallet-domain`, `routes` F4 (allocation=backend amount) | **H2 "committed payable survives zero balance" + drop-retry single-flight absent**; no wallet-row-on-checkout component |
| 7 | Address/billing/GST/delivery | `addresses-api`, `address-validation`, `gst-domain`, `gst-client`, `delivery-sheet` | No address-form / billing-picker / GST-card / delivery-sheet **components**; delivery-survival-across-payment needs a web router analogue |
| 8 | Checkout summary + server-authoritative pricing | `checkout-api` (viewCheckout maps server totals), `checkout-gate`, `routes` | No checkout-page SSR/component; **amountParity "gateway holds old amount → refuse sheet & retire order" has no V2 equivalent** |
| 9 | Order creation + idempotency | **Strong** — `routes` (same basket reuses `client_order_ref`, changed differs, reconcile/cart_hash 409, already-paid clears identity), `checkout-identity` (newOrderRef, F1 fail-closed, F2 session not persisted) | Browser double-submit across two tabs / rapid double-click not e2e-tested |
| 10 | Cashfree session creation + hand-off | `cashfree-web` (`launchCashfreeCheckout`, `classifySdkResult` advisory, `cashfreeMode`), `routes` F2 | **Real browser Cashfree modal/redirect checkout is untested — the single biggest gap**; only a unit classifier exists |
| 11 | SUCCESS/FAILED/PENDING/USER_DROPPED/RECONCILE | `payment-flow` (`classifyOrderOutcome` backend-authoritative; FAILED/USER_DROPPED→UNKNOWN resumable; terminals final), `cashfree-web` | No **visibility-return reconciliation** (tab refocus after redirect); no drop/reconcile through a real SDK session |
| 12 | Payment verification / late success / retry-resume | `payment-flow` (`pollOrderOutcome` 15s window, keeps polling through ACTIVE, never mutates), `routes` (already-paid) | No bounded-verification **UI/countdown** component; **no resume-from-Orders browser flow**; no visibility-return re-poll |
| 13 | Stock reservation + release | `stock-truth` (refusal + freshness); `checkout-api` remove posts reservation (release) | Release only partially modelled; no browser stock-conflict-at-pay; no restore-plan port |
| 14 | Orders/tracking/invoice/cancellation/reorder | `order-detail` (mapOrderDetail paid/lane/stage fail-closed, mapTracking delivered-from-courier, coupon discount) | **No reorder/cartSameness, no invoice download (browser), no cancellation, no tracking-page component** — large gap |
| 15 | Shared backend cron/sweeper interactions | **none** | **Neither repo unit-tests sweeper effects**; no V2 contract test asserts it tolerates backend auto-expiry / `order_status` flips (legacy-docroot sweepers are a known live hazard) |
| 16 | Security / authorization / identity isolation | **Strong** — `checkout-identity` (F1/F2), `session-identity-cleanup` (F7), `middleware` (CSRF 403 cross-origin), `routes` (config fail-closed), `auth-api`/`wallet-api`/`addresses-api`/`support-api` (raw token + token-owner `user_id`, never browser-chosen) | No browser CSRF / httpOnly-cookie / XSS test; no multi-session customer-isolation e2e |

### 3.1 Biggest browser-level gaps (journeys with ZERO automated browser coverage), priority order

1. **Real Cashfree browser checkout (J10/J11)** — only pure-function classifiers exist; nothing opens the SDK modal or follows a redirect return. Highest money-risk. → **Playwright e2e vs V2 staging + Cashfree sandbox.** (Note: the drop→terminate leg of this was proven *manually* live on 2026-12-09 — see the D1 work — but is not yet automated.)
2. **SSR/hydration of Home, listing, PDP, checkout (J2/J8)** — zero render tests; data-map is proven, on-screen server-authoritative totals + hydration-without-mismatch are not. → **testing-library/react + Playwright.**
3. **Refresh / session-restore (J1)** — cookie→SSR auth restoration on hard refresh, and "network blip ≠ expiry" in the running app, untested.
4. **Back/forward navigation & history guards (J8/J12)** — RN `backGuard`/`verifySeal`/`statusReturn` have no web analogue tested; web needs `popstate`/`beforeunload`/router-history via Playwright.
5. **Multi-tab consistency (J3/J6/J16)** — cross-tab cart sync, logout propagation, identity isolation via `storage` events untested (`queue` proves single-context only).
6. **Visibility-return reconciliation (J11/J12)** — `document.visibilitychange`-driven re-poll after returning from Cashfree untested (`pollOrderOutcome` is unit-only).
7. **Resume-payment & reorder (J12/J14)** — the New App's richest journeys (`resumePayment`, `unifiedContinue`, `cartSameness`, `restoreCart`) have **no V2 counterpart** in logic or browser.
8. **Shared sweeper tolerance (J15)** — uncovered on both sides.

---

## 4. Deliverable counts (item 7.1–7.7) — Phase-1 figures

| # | Metric | Value |
|---|---|---|
| 7.1 | New App test count | **248 files / ~3,090 cases** (~3,220 with `.each`) |
| 7.2 | Existing V2 test count | **52 files / 548 cases** |
| 7.3 | Directly reusable (A) | **~69 New App shared-contract files**; the **majority already A-covered** in V2; **~11 A-gap** files to port |
| 7.4 | Reusable-with-adaptation (B) | the RN **behaviour** core of ~172 component files — delivered as V2 **components + Playwright** (not a 1:1 count; ~8 clusters, see §2.B) |
| 7.5 | Not-applicable (D) | ~20+ RN/native-only tests (SMS-retriever ×4, voice/camera/OCR ×5, native SDK/diag, hardware-back, native share) — reasons in §2.D |
| 7.6 | Website-specific new (C) | ~13 net-new web test areas (§2.C) — of which SEO/routes/sitemap/middleware **already exist** |
| 7.7 | Total applicable V2 coverage | **Logic/contract: strong** (548 node-env already mirror most A). **Browser/component/E2E: 0 today** — the real build-out |

> ⚠️ Per item 8, parity is **not** claimed from counts. The 548-vs-3,090 gap is mostly RN component tests that don't transfer; the honest statement is: **V2 has strong node-level contract/business parity and zero browser/component/E2E coverage.**

## 5. Preliminary scorecard (item 7 final scorecard) — Phase-1 read, logic only

Ratings reflect the mapping, before Phase-2 execution. "Logic" = node-env unit/contract; "Browser" = component/SSR/E2E.

| Dimension | Phase-1 rating | Basis |
|---|---|---|
| **API/contract parity** | 🟢 Strong | most A-covered; raw token, form body, token-owner identity all pinned |
| **Commerce/business-rule parity** | 🟡 Strong w/ gaps | resume-eligibility, reorder+pagination, campaign price-parity unported |
| **Payment lifecycle parity** | 🟢 Logic strong / 🔴 no browser E2E | backend-PAID, SDK-advisory, pending≠failed, late-success, dup-order all ✅; real Cashfree browser checkout untested |
| **Auth/session parity** | 🟢 Logic strong / 🟡 browser gaps | OTP/session/identity solid; no refresh-restore / multi-tab |
| **Cart/checkout parity** | 🟡 Logic strong / 🔴 no component | server-authoritative money pinned; no rendered cart/checkout/coupon/wallet |
| **Browser/UI parity** | 🔴 Absent | zero component/SSR/hydration/responsive tests |
| **Security/authorization** | 🟢 Logic strong / 🟡 browser gaps | F1/F2/F7 identity, CSRF-origin 403, fail-closed config; no browser CSRF/cookie/XSS e2e |
| **E2E coverage** | 🔴 Absent | no Playwright; no node-HTTP-contract e2e (New App has 7) |
| **Build/release readiness** | 🟢 Green | `vitest` 548 ✅ · `tsc` ✅ · `next build` ✅ |

## 6. Recommended Phase-2 plan (execution + adaptation)

Structural finding: V2 needs **two net-new test layers** that don't exist today, plus the A-gap ports. Suggested order (safest/highest-value first), all on a dedicated `test-parity` branch, staging + Cashfree sandbox only:

1. **Port the ~11 A-gap contract tests** (pure vitest node-env — fast, no new infra, money-critical): resume-eligibility, reorder+pagination, campaign price-parity, in-flight guard, centralised client/errors, body-deadline. *Highest value per effort.*
2. **Add a jsdom vitest project + `@testing-library/react`** and port the money-path **components** first (coupon sheet, checkout summary/amountParity, wallet row), then cart/address/GST/delivery, then home/PDP/search.
3. **Add a node-level HTTP-contract e2e suite** (env-gated, mirrors New App `test/e2e/*`) hitting both the AKT staging backend and V2's own `app/api/**` BFF routes.
4. **Add a thin Playwright pass** for the four irreducibly-browser journeys: real Cashfree checkout, refresh/session-restore, back/forward guards, visibility-return reconciliation.
5. **Execute everything**, record exact commands + results, fix only genuine V2 defects (no weakened assertions, no skips-to-green), and finalise the scorecard + CI regression strategy (item 7.13).

**Invariants (item 5) each new/ported test must assert:** backend alone determines PAID · SDK callbacks are not proof · pending ≠ failed · late SUCCESS honoured · retry/resume uses correct order identity + basket rules · duplicate order prevented · wallet held/settled/released only under backend conditions · coupon reserve/consume correct · stock not wrongly decremented/released · purchase tracking backend-PAID-gated + deduped · V2 uses the same shared `api-*` contracts.

---

*Phase 1 complete (inventory + mapping). No tests copied/modified, no production writes, no deploy. Phase 2 awaits go-ahead.*

---

## 5. V2 current green baseline (captured 2026-12-09) [RUN]

- `vitest run` → **548 passed / 52 suites**, 0 skipped.
- `tsc --noEmit` → clean (exit 0).
- `next build` → **✓ compiled successfully, 30/30 pages generated, exit 0** (42 BFF API routes + 30 app routes).
- `next lint` → not a gate (no eslint configured).

**V2 is build-, type- and test-green at baseline.**

---

*Prepared read-only in Phase 1. No tests copied/modified yet, no production writes, no deploy.*
