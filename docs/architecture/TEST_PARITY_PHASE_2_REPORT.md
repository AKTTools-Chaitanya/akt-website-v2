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

## 2. Phase A — shared business-rule contract ports (reusable contracts COMPLETE)

Reconciled the Phase-1 "~11 A-gap" estimate against the actual New App inventory **and V2's actual code**
(each verdict verified against V2, not inferred from filenames — per the "do not claim gaps closed by
count" instruction). Verdict legend: **PORTED** (added this phase) · **A-COVERED** (already asserted by a
named V2 test) · **N/A** (architecturally not applicable to V2's server-side BFF model, with reason) ·
**RECLASSIFIED** (an RN-client concern that is B-class/Phase-E, not a Phase-A contract) · **INTEGRATION
GAP** (contract ported but not wired into a live V2 flow).

| # | New App contract | Cases | Verdict + evidence |
|---|---|---|---|
| 1 | `resumeEligibility.test.ts` | 15 | **PORTED as a contract, but an INTEGRATION GAP.** `lib/resume.ts` + `resume.test.ts` (15 pass, fail-closed precedence preserved). **NOT wired:** V2 has no resume-from-orders flow — `mapOrderDetail` carries no session/expiry/blocked fields and the order-detail page has no "complete payment" affordance. Resume-from-orders is **NOT covered end-to-end** until that feature is built (Phase C / Orders later-phase): needs (a) backend session+expiry surfaced via `api-view-order`, (b) `mapOrderDetail` to carry them, (c) an order-detail resume CTA, (d) the `resumeEligibility` gate + `launchCashfreeCheckout` on the stored session. Counted as **Not-implemented (feature)** in the scorecard. |
| — | `money.ts` (`inr`/`money`) | 8 | **PORTED + V2 DEFECT FIXED.** `lib/price.ts formatINR` rendered `₹NaN`/`₹∞`; guarded to `₹0`. `price.test.ts` (8 pass). |
| — | payment-identity (amountParity / walletResume H2 / changedBasket matrix) | — | **PORTED (additive).** `lib/__tests__/payment-contracts.test.ts` (6 pass) — explicit named assertions over V2's existing `resolveIdentity`: price-only change re-keys (stale amount never reused), stored committed payable survives a live-balance drop, terminal-vs-active reuse matrix. |
| 2 | `riskyEndpoints.contract` (reorder) | 28 | **N/A / A-COVERED.** Payment subset A-covered (`checkout-api.test.ts`, `routes.test.ts`). `api-reorder restore_context` is an RN client-side-restore field V2 does not send — V2 delegates restore to the backend (`orders-api reorder`). No `stock-notify-me` feature exists in V2. |
| 3 | `orders.service.test.ts` (pagination) | 10 | **A-COVERED / N/A.** `listOrders` encodes the broken-`total_pages` rule + empty-is-not-error + `payment_status→lane`; exercised via `routes.test.ts`. The full-page pagination loop is UI-level (`app/account/orders/page.tsx`) → Phase B/C. |
| 4 | `campaignDisplay.test.ts` | 12 | **N/A (RN cross-surface).** V2's home campaign (`lib/home.ts toBanner`/`intentHref`) resolves admin Intents to **internal paths only** (never emits a raw URL → hero is structurally sanitised); effective-price lives in `lib/price.ts priceView` (A-covered by `price.test.ts`). No cross-surface campaign-price duplication exists to reconcile. |
| 5 | `paymentClassification` (in-flight guard) | 57 | **A-COVERED.** Classifier A-covered by `payment-flow.test.ts`; the in-flight single-flight latch by `payment-flow.test.ts` (`makeDropGuard`). The sheet-level "no second sheet while launching/verifying" is a component behaviour → Phase B/C. |
| 6 | `client.test.ts` + `errors.test.ts` | 13 | **RECLASSIFIED (B/Phase-E).** V2's `lib/api.ts` is an intentionally simple server-side BFF fetch — no transport NETWORK/TIMEOUT/SERVER taxonomy. That RN flaky-network resilience is not a V2 business rule; V2's transport behaviour belongs in Phase E (HTTP contract). |
| 7 | `requestDeadline.test.ts` (body-timeout) | 10 | **RECLASSIFIED (B/Phase-E).** Same reason — V2's BFF has no AbortController/body-timeout; adding one is an infra change, not a contract port. Phase E. |
| 8 | `home.adapter.test.ts` (availability, hero sanitisation) | 8 | **A-COVERED.** Hero sanitisation structural (`intentHref`, above); availability/stock by `stock-truth.test.ts`; section shaping by `home-section-kinds.test.ts`; personalised-key exclusion in `getHomeView`. |
| 9 | `product.rich.test.ts` | 24 | **DEFERRED (low money-risk).** Needs V2 PDP content-mapper assessment; not a money/payment contract. Tracked as outstanding, not claimed. |
| 10 | `productByIds.test.ts` | 10 | **N/A.** The recently-viewed defensive filter is moot — `getHomeView` excludes personalised keys from the anonymous ISR fetch entirely. |
| 11 | `env.test.ts` | 15 | **DEFERRED (assess).** V2's `config.ts` host-guard differs from the RN env guard; not a money contract. Tracked as outstanding, not claimed. |

**Reconciliation of the ~11 estimate → actual:** the Phase-1 figure over-counted. Of the 11 candidate areas,
**3 warranted a port** (resume-eligibility — now an integration gap; money-format — with a real defect fix;
payment-identity explicit assertions), **4 were already A-covered** by V2's existing 54-file suite, **2 are
architecturally N/A** to V2's server-side BFF, **2 reclassified** to Phase E (client transport resilience),
and **2 remain deferred** as low-money-risk non-contract items (`product.rich`, `env`). The dominant finding:
V2's existing suite already covers the great majority of the New App's **reusable business-rule contracts**;
the New App's larger surface is RN/native-client mechanics (Phase D native-only) and component/browser behaviour
(Phases B/C), not unported shared business rules.

**Outstanding Phase-A items (honest, not closed):** `resumeEligibility` live wiring (feature, Phase C);
`product.rich` and `env` ports (deferred, low money-risk). **Defect fixed:** `formatINR` non-finite guard.
No backend/lifecycle change.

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

## 4. Phase B — component testing (IN PROGRESS)

**Harness (done):** a vitest **workspace** — `node` project (the 577 existing tests, env unchanged) +
`dom` project (`jsdom` + `@testing-library/react` + `user-event` + `jest-dom`), selected by the
`*.dom.test.tsx` suffix. Includes are **bounded to source dirs** so the crawl never walks `.next` (an
unbounded glob took ~16 min; bounded it is ~4 s). Automatic JSX runtime. Setup unmounts after each test.

**Component suites (COMPLETE — 51 tests across all 9 priority areas):**

| Area | File | Money/behaviour asserted |
|---|---|---|
| Checkout/cart amount bar | `checkout/Primitives.dom` (6) | C1 stale-total dimmed while repricing; disabled CTA unfollowable; loading disables submit; breakup disclosure |
| Payment result screens | `checkout/PaymentResult.dom` (6) | **PAID is the only screen claiming success + the only one mounting PurchaseTracker**; ACTIVE/terminal/session-missing never claim paid; resumable continues the SAME order; re-check never pays |
| Coupon win | `cart/CouponWin.dom` (3) | server-confirmed saving only; accessible alertdialog; unskippable by backdrop tap |
| Coupon sheet | `cart/CouponSheet.dom` (9) | presents, never decides (apply goes through host→server); **double-tap applies once** (in-flight guard); ineligible greyed + shortfall; spent→Used tab; refusal surfaced not swallowed; `formatValidTill` pure |
| Rewards track | `cart/RewardsTrack.dom` (5) | **MOV blocker leads even when the coupon is already unlocked**; Apply passes the server code; not-unlocked offers Add items |
| Cart qty stepper | `QuickAdd.dom` (5) | Add adds one + tracks; +/− set exact qty + track each unit; sold-out with empty cart stops the tap; **sold-out KEEPS the stepper when a line exists** (can still reduce) |
| OTP input | `OtpInput.dom` (6) | OTP_LENGTH labelled cells; full-code paste fires onComplete **exactly once** (no double auto-verify); error role=alert |
| Delivery selection | `checkout/DeliverySheet.dom` (7) | rank/badge pure helpers (cheapest only, never an inferred "Fastest"); **nothing pre-selected**; choose reports id + closes |
| Home/PDP/search shelf | `ProductCard.dom` (4) | on-sale pill + sale price + struck MRP + Save; not-on-sale hides them; **sold-out hides the sale pill + disables add**; links by slug |

**Noted N/A:** the wallet "row" is inline in `app/checkout/page.tsx` (not a standalone component); its
money logic is already covered by `wallet-domain.test.ts` (node). The reorder teaser (`ReorderTeaser.tsx`)
is an honest static sign-in placeholder — reorder is not wired in V2 (see §2 #1), so there is no interactive
behaviour to assert yet.

**Phase B is complete** for the 9 priority component areas (51 dom tests). Deeper flows that need a live
DOM across navigations (SSR/hydration, refresh/restore, visibility-return) are Phase C (Playwright).

## 5. Phase E — HTTP/API BFF contract (DONE, two layers)

**Layer 1 — offline wire contract (already A-covered).** V2's BFF request shaping is thoroughly
asserted by the existing node suite: every `*-api.test.ts` captures the fetch call and checks the exact
contract — **POST + `application/x-www-form-urlencoded`** body (via `URLSearchParams`), the **RAW token
in `Authorization` with NO `Bearer`** (`auth-api`, `addresses-api`, `checkout-api`, `account-deletion-api`),
auth-false endpoints carry no token, and `routes.test.ts` covers the handler contracts (place/status/
summary/coupon incl. the F1–F4 money invariants, identity gating, 401/403). Nothing to add here — adding
more would duplicate.

**Layer 2 — live-staging contract (the gap, now built).** V2 had no equivalent of the New App's
`test/e2e/*.staging.e2e.test.ts`. Added a gated `e2e` vitest project + `test/e2e/`:

| File | Adapter under test | Contract asserted |
|---|---|---|
| `home.staging.e2e.test.ts` | `lib/home.ts getHomeView` | normalized sections; product rails are server-priced + linkable; **no personalised leak**; hero links internally |
| `catalog.staging.e2e.test.ts` | `lib/api.ts getProducts`/`getProductBySlug` | listing returns server-priced linkable items; slug **round-trips** to the same product |

These drive the **same adapters the SSR/route layer uses** against the shared staging react-api, so
they prove V2 and the New App read the shared contract identically. They **self-gate on `AKT_E2E=1`**
(`describe.skip` otherwise) — in a normal run they are discovered but **skipped** (4 skipped), exactly
as the New App's own e2e are skipped in CI. **Not executed in this environment** (no staging creds and
the default host is not confirmed-safe to hit from here); run doc + the token-command pattern for future
authenticated (cart/orders/checkout-sandbox) contract tests are in `test/e2e/README.md`.

**Status:** offline BFF contract ✅ covered; live-staging harness ✅ written + gated, ⏳ not yet executed
against staging (needs a staging host + the read-only token command).

## 6. Phase C — Playwright browser regression (DONE, hermetic + gated staging)

A Playwright project drives a real Chromium (bundled, no system-Chrome channel) against `next dev`, in
**desktop (1280×800)** and **mobile (375×812)** projects. Two modes:

**Hermetic (default — runs anywhere, no backend/credentials).** The dev server's `API_BASE_URL` points
at a dead port, so backend fetches fail fast and the app degrades to an empty catalogue by design; the
browser-only dimensions are therefore deterministic:

| Spec | Dimension asserted |
|---|---|
| `smoke.spec.ts` | homepage SSRs a titled shell; no horizontal overflow |
| `regression.spec.ts` → SSR+SEO | branded title, `<meta description>`, `html lang=en`, JSON-LD present, `main` landmark |
| → Hydration | no hydration-mismatch console error and no uncaught exception after hydrate |
| → Responsive | **no horizontal overflow** at `/`, `/cart`, `/categories` (run under *both* viewports) |
| → Consent | the cookie dialog appears on a first visit; **Decline persists across reload** (privacy-preserving) |
| → Navigation | cart↔home via the router; **Back** restores the previous URL |
| → Not found | an unknown route returns a real **404** shell, not a crash |

**Result (hermetic):** **22 passed + 4 skipped** across desktop + mobile [RUN] (after fixing the hydration
test to wait on `load`+settle rather than `networkidle`, which never idles under Next dev's HMR socket).

**Staging (data-dependent — gated).** `staging-flows.spec.ts` is **skipped** unless
`AKT_PW_STAGING=1` + `API_BASE_URL` point at staging: cart persistence across reload, and the
payment-return / visibility-return behaviour (checkout steps Cashfree-sandbox only). **Not executed in
this environment** (no staging backend). Run doc in `test/browser/README.md`.

**Status:** hermetic browser regression ✅ passing; data-dependent flows ✅ written + gated, ⏳ not yet
run against staging.

## 7bis. Phase status summary

| Phase | State |
|---|---|
| A — reusable contract ports | ✅ complete (3 ported incl. a defect fix; rest A-covered/N/A/reclassified) |
| B — component tests | ✅ complete (9/9 priority areas, 51 jsdom tests) |
| C — Playwright browser | ✅ hermetic passing; staging flows gated/not-run |
| D — payment parity | 🟡 inventory + invariant map done; logic strong in V2; originals not executed here |
| E — HTTP contract | ✅ offline covered; live-staging harness gated/not-run |
- **C:** Playwright for the browser-adapt payment rows + SSR/hydration, refresh/restore, back/forward, multi-tab, visibility-return, responsive 320–1920.
- **E:** node-HTTP contract suite (env-gated) mirroring New App `test/e2e/*`, hitting the AKT staging backend **and** V2's `app/api/**` BFF (form-encoded body, raw token, cookie identity, server-authoritative totals, idempotency).

## 7. Execution log, failures, remaining gaps, scorecard — accumulating

| Run | Result |
|---|---|
| `vitest run` (post Phase-A step 1) | 571 pass / 54 files [RUN] |
| `vitest run` (reusable contracts complete) | 577 pass / 55 files [RUN] |
| `vitest run` (Phase B in progress) | 610 pass / 61 files (577 node + 33 dom) [RUN] |
| `vitest run` (Phase B complete — 9 areas) | 628 pass / 64 files (577 node + 51 dom) [RUN] |
| `vitest run` (Phase E e2e harness added) | **628 pass + 4 skipped / 66 files** (gated e2e skip without AKT_E2E) [RUN] |
| `tsc --noEmit` | clean [RUN] |
| `next build` | ✓ (from baseline; re-run before final) |

**Phase-A reusable-contract ports are complete** (ported / A-covered / N/A / reclassified / deferred — see §2).
Per instruction, stopping the port phase here; Phase B (jsdom + React Testing Library) is next.

Scorecard (Covered-passing / Covered-failing / Not-implemented / N-A / Not-verified / Blocked) to be finalised after Phases B–E execute. Preliminary 9-dimension read is in the Phase-1 report §5; payment lifecycle is 🟢 at logic level, 🔴 for browser E2E until Phase C.

---

*Phase 2 in progress on `test-parity`. No production writes/payments/deploy; no backend/lifecycle change; existing tests preserved.*
