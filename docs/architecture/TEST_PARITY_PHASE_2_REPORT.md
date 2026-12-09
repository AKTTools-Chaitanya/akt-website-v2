# AKT Website V2 — Test-Parity Phase 2 Report

**Date:** 2026-12-09 · **Status:** IN PROGRESS · **Branch:** `test-parity` (continuation of `fix/g3-rc3-scroll-modal`)
**Baseline commits:** Phase-1 report `7a4233f` · Phase-A increment `c377d85` (HEAD at writing).
**Boundaries honoured:** staging + Cashfree sandbox only; no production writes / payments / deploy / cron; no backend or payment-lifecycle change; no weakened/skipped/deleted tests; no merge without approval.

Companion: Phase-1 inventory + mapping is in `TEST_PARITY_CERTIFICATION_2026-12-09.md`.

Evidence classes: **[SRC]** source · **[RUN]** live run · **[NV]** not verified.

---

## 1. Baselines

| | Value |
|---|---|
| New App | `akt-nextgen-app` @ `integration/cfupiweb-v54`; Jest + jest-expo + RTL; 248 files / ~3,090 cases |
| Website V2 | `akt-website-v2` @ `test-parity` (from `fix/g3-rc3-scroll-modal` `9853316`); vitest node-env |
| V2 at Phase-2 start | 52 files / **548** tests; `tsc` clean; `next build` ✓ (30 pages) |
| V2 now (post Phase-A step 1) | 54 files / **571** tests (+23); `tsc` clean [RUN] |

---

## 2. Phase A — shared business-rule contract ports (IN PROGRESS)

Reconciled the Phase-1 "~11 A-gap" estimate against the actual New App inventory (test counts in parens):

| # | New App gap file | Cases | V2 action | Status |
|---|---|---|---|---|
| 1 | `resumeEligibility.test.ts` | 15 | Ported as `lib/resume.ts` + `lib/__tests__/resume.test.ts` (all 15 assertions, fail-closed precedence preserved). Wiring into `mapOrderDetail` deferred to Phase C. | ✅ **DONE** (15 pass) |
| — | `lib/money.ts` (`inr`/`money`) | 8 | V2 uses `lib/price.ts formatINR` (whole-rupee by design). Found + fixed a V2 defect: `formatINR` rendered `₹NaN`/`₹∞`; now guarded to `₹0`. Added `lib/__tests__/price.test.ts` (grouping, rounding, non-finite guard, `priceView`). | ✅ **DONE** (8 pass, 1 defect fixed) |
| 2 | `riskyEndpoints.contract.test.ts` (reorder, stock-notify-me) | 28 | Payment subset already A-covered (`checkout-api`); port `api-reorder` (restore_context) + `api-stock-notify-me`. | ⏳ pending |
| 3 | `orders.service.test.ts` (pagination) | 10 | Port the "page past broken `total_pages`" list heuristic. | ⏳ pending |
| 4 | `campaignDisplay.test.ts` (price parity) | 12 | Cross-surface effective-price parity + zero/neg refusal. V2 has no campaign handling — assess whether V2 renders campaign prices before porting. | ⏳ pending (assess) |
| 5 | `paymentClassification.test.ts` (in-flight guard) | 57 | Mostly A-covered (`payment-flow`); port the explicit `attempt=in-flight` second-sheet refusal. | ⏳ pending (Phase D) |
| 6 | `client.test.ts` + `errors.test.ts` | 13 | Centralised transport (NETWORK/TIMEOUT/SERVER, HTML-db-error→SERVER, unauth hook) + message→code table. | ⏳ pending |
| 7 | `requestDeadline.test.ts` (body-timeout) | 10 | **Needs a V2 client change** (no AbortController/timeout in `lib/api.ts` today) — flagged; touches all 42 routes, so scoped carefully, not bolted on. | ⏳ flagged |
| 8 | `home.adapter.test.ts` (availability precedence, hero sanitisation) | 8 | Port OOS-first precedence + non-http hero-target reject. | ⏳ pending |
| 9 | `product.rich.test.ts` | 24 | PDP rich-content/related-slim mapping (low money-risk; needs V2 PDP content mapper). | ⏳ pending |
| 10 | `productByIds.test.ts` | 10 | Recently-viewed defensive filter — V2 excludes personalised keys server-side; likely **N/A**, confirm. | ⏳ assess |
| 11 | `env.test.ts` | 15 | Host-guard both directions — V2 has a different `config.ts`; assess. | ⏳ assess |

**Defect fixed this phase:** `formatINR` non-finite guard (money-safety). No backend/lifecycle change.

---

## 3. Phase D — Payment test inventory (source of truth) [SRC]

Discovered the complete New App payment suite. **Key structural fact:** `jest --listTests test/e2e` = 7 files, **none payment**. Every payment test is a jest-expo unit/component test under `src/**/__tests__/` running against a **mocked Cashfree native SDK** (`test/setup.ts`) — so the **entire payment suite (~55 files, ~550+ `it()` cases; `checkoutPayment.test.tsx` alone ≈120) is safely runnable offline**; nothing drives a real gateway.

### 3.1 Enabled Cashfree methods (actual config/impl)
- Full **drop-in sheet**: `src/lib/cashfree.ts:768` `doPayment(new CFDropCheckoutPayment(session, null, null))` — theme + components `null`, so **no client method restriction**; the Cashfree server `ORDER_CONFIG` decides what renders.
- Configured set: **UPI (device-gated), Card, Net Banking, Wallet, Pay Later** (`cashfree.ts:326-334`, AKT-CFUPIWEB).
- **Web-checkout fallback** (`doWebPayment`/`CFWebCheckoutPayment`, same session) when no UPI app installed — this is the **AKT-CFUPIWEB** path, and V2's own D1/web-checkout work already targets it.
- Second payment entry point: **wallet top-up** (`api-add-wallet` → `api-cashfree-payment-status type=wallet` → same sheet).
- **Pre-existing coverage gap (New App):** no method-specific test exists (no card-entry / bank-pick / pay-later test) — the app never branches on method, the gateway does. Only **UPI** has device-conditioned tests. → For V2 this means method-level parity is asserted at **session-creation + sheet-open**, not per-method; documented as a gap inherited from the New App, not invented.

### 3.2 Invariant coverage — the release gate [SRC]

| Invariant (item 5 / D6) | New App proof | **V2 status** |
|---|---|---|
| Backend alone declares PAID | `paymentClassification`, `checkoutPayment`, `resumePayment`, `topup` | 🟢 `payment-flow` (`classifyOrderOutcome`), `checkout-api` (`pickOrderStatus`), `analytics` (`firePurchaseIfPaid`) |
| SDK callback is not proof | `cashfree.test.ts`, `checkoutPayment` (AKT-CFVERDICT) | 🟢 `cashfree-web` (`classifySdkResult` advisory) |
| Back/Cancel/Close ≠ failure | `dropNav`, `reconcile`, `cfLaunch` | 🟢 logic (`payment-flow` FAILED/USER_DROPPED→UNKNOWN); 🔴 browser visibility-return = Playwright gap |
| PENDING/unresolved stays resumable | `verifyDeadline`, `deadlineReturn`, `boundedVerification` | 🟢 `payment-flow` (`pollOrderOutcome` through ACTIVE) |
| Late SUCCESS honoured | `dropNav` (AKT-LATEPAID), `verifyDeadline`, `resumePayment` | 🟢 `payment-flow`, D1 `refuse:backend-paid` sticks |
| PAID never terminated / effects never released | `changedBasket` (E), `amountParity`, `terminalOffer`, `walletDropRetry` | 🟢 D1 (`refuse:backend-paid`), `payment-flow` terminals; 🟡 changedBasket M-matrix not fully ported |
| Same-basket resume uses `client_order_ref` + stored session | `newOrderIdentity`, `checkoutIdentity`, `paymentRecovery` | 🟢 `checkout-identity`, `routes` (same basket reuses ref) |
| Changed-basket termination rules | `changedBasket` (A/M-matrix), `dropTerminal` | 🟡 `routes` (changed basket differs) partial; **M-matrix port pending** |
| Duplicate submission → one order/session | `payLatch`, `checkoutPayment` (A2), `outstandingOrder`, `topup` | 🟢 `checkout-identity`, `routes`, `makeDropGuard` |
| Wallet HOLD/SETTLED/RELEASED backend-controlled | `walletDropRetry`, `walletResume`, `walletLedgerLabels` | 🟢 `wallet-domain`, `checkout-api dropTransaction`; 🟡 `walletResume` committed-allocation-survives-zero-balance (H2) **gap** |
| Coupon reserve/consume backend-controlled | `checkoutCoupon`, `couponRemove`, `couponWin` | 🟢 `checkout-api`, `coupon-offer`, `coupon-sheet` |
| Purchase tracking PAID-gated + deduped | **No New App test** (closest: `recoveryCart`) | 🟢 **V2 is STRONGER** — `analytics.test.ts` (`purchaseEligible`/`firePurchaseIfPaid`) |

**Reading:** the payment *logic* invariants are already strong in V2 (several stronger than the New App). The open items are a handful of **reusable-gap ports** (changed-basket M-matrix, in-flight guard, amountParity, walletResume H2, resume/reorder: `unifiedContinue`/`restoreCart`/`restoreStock`/`cartSameness`/`orderDetailPrecheck`, `verifyDeadline` schedule) and the **browser layer** (visibility-return reconcile, back-guard, cfLaunch watchdog → Playwright).

### 3.3 Port classification (what becomes what)
- **Reusable → vitest port** (pure logic): `paymentClassification` (in-flight), `changedBasket`, `newOrderIdentity`, `outstandingOrder`, `terminalOffer`, `dropTerminal`, `walletResume`, `walletDropRetry`, `recoveryCart`, `unifiedContinue`, `restoreCart`, `restoreStock`, `cartSameness`, `orderDetailPrecheck`, `boundedVerification`, `verifyDeadline`, `amountParity` (arithmetic), `checkout.money`, `coupon`, `walletLedgerLabels`, `orders.*`, `orderRef*`. (resume-eligibility ✅ done.)
- **Browser-adapt → Playwright** (Phase C): `reconcile`/`dropNav`/`deadlineReturn` (visibility-return), `backGuard`/`verifySeal` (popstate/beforeunload), `cfLaunch` (redirect watchdog), `failedRetry`, `statusReturn`/`statusRecovery`, `payOverlay`, `topup` browser flow.
- **Native-only → excluded with reason** (D3): `cfReturn` (covered-sheet = Android taskAffinity, no web analogue), `cfBackToSheet` (`CfSheet.bringToFront`), `cfSheet` (native bridge), the AppState/liveness/refront/stale-task mechanics inside `cashfree.test.ts`, swipe-back gesture. **Their *customer outcome* (late-success, drop≠failure, no-second-session) is covered by the reusable + Playwright rows above — only the native mechanism is excluded.**

### 3.4 Back / Cancel / Close / Return coverage (web mapping)
Hardware-Back→`popstate`/`beforeunload`; AppState-foreground→`visibilitychange`/`pageshow`; SDK-Cancel/USER_DROPPED→redirect `?status`/no-verdict return; covered-sheet re-front→**no web analogue (excluded)**. Each gets a Playwright test in Phase C.

---

## 4–6. Phases B (component), C (Playwright), E (HTTP contract) — PENDING

- **B:** add a jsdom vitest project + `@testing-library/react`; component tests money-path first (checkout summary/amountParity, coupon sheet, wallet row), then cart/address/GST/delivery, then home/PDP/search, then OTP UI.
- **C:** Playwright for the browser-adapt payment rows + SSR/hydration, refresh/restore, back/forward, multi-tab, visibility-return, responsive 320–1920.
- **E:** node-HTTP contract suite (env-gated) mirroring New App `test/e2e/*`, hitting the AKT staging backend **and** V2's `app/api/**` BFF (form-encoded body, raw token, cookie identity, server-authoritative totals, idempotency).

## 7. Execution log, failures, remaining gaps, scorecard — accumulating

| Run | Result |
|---|---|
| `vitest run` (post Phase-A step 1) | **571 pass / 54 files** [RUN] |
| `tsc --noEmit` | clean [RUN] |
| `next build` | ✓ (from baseline; re-run before final) |

Scorecard (Covered-passing / Covered-failing / Not-implemented / N-A / Not-verified / Blocked) to be finalised after Phases B–E execute. Preliminary 9-dimension read is in the Phase-1 report §5; payment lifecycle is 🟢 at logic level, 🔴 for browser E2E until Phase C.

---

*Phase 2 in progress on `test-parity`. No production writes/payments/deploy; no backend/lifecycle change; existing tests preserved.*
