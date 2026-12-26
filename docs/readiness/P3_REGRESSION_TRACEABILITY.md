# P3 — AKT Website V2: Canonical Regression Baseline & App→Website Traceability

**Phase:** P3 — preserve the New App regression corpus as the behavioural source of truth, and map every canonical scenario to its website equivalent.
**Date:** 2026-12-20.
**Method:** read-only inventory of both test corpora.
- New App (source of truth): `/Users/chaitanya/Developer/AKT/nextGenApp` — Jest, **248 test files** (`jest-expo`, colocated `src/**/__tests__`, device-E2E in `test/e2e/*.staging.e2e.test.ts` gated by `AKT_E2E`).
- Website V2: `/Users/chaitanya/Documents/Developer/projects/AKT/WebApp-admin/migration/website_v2` — vitest **79 files / 774 leaves** (`vitest run`), Playwright **3 hermetic + 2 staging-gated** specs, live-staging vitest contract in `test/e2e/` (gated `AKT_E2E=1`).

Every `file:line` below is repo-relative to the respective repo.

---

## Headline

**Parity on business-rule *logic* is strong and deliberate** — the website team has *ported* the New App's money, identity, resume-eligibility, coupon, wallet and payment-verdict contracts into vitest, often one-for-one (e.g. `payment-flow.test.ts` mirrors `paymentClassification.test.ts`; `payment-contracts.test.ts` ports `amountParity`/`walletResume`/`newOrderIdentity`; `resume.test.ts` ports `resumeEligibility`; `checkout-identity.test.ts` ports `basketKey`/`newOrderRef`). The money-authority invariant ("backend is the sole authority; an unreadable answer is never a failure") is enforced on both sides.

**The gaps are in executing end-to-end coverage and in the resume/restore sub-tree**, plus one parity question to verify (MOV). No canonical *logic* contract is wholly unmapped.

---

## Traceability matrix (by canonical domain)

Status key: **✅ Covered** (website has an equivalent assertion) · **◐ Partial** (logic mapped, UI/e2e or a sub-path missing) · **○ Missing** · **n/a** (out of client scope / deferred phase).

### 1. Payment — verdict classification, poll/confirm, drop/terminate, web-SDK

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| Gateway-answer classification A/C/C2/C4 + "nobody could tell" D–L → unresolved, never a verdict | `paymentClassification.test.ts:45–218` | `payment-flow.test.ts:9–32` (PAID/ACTIVE/TERMINATED/EXPIRED pass-through; unreadable/absent→UNKNOWN; FAILED-looking→UNKNOWN resumable) | ✅ |
| payment_state precedence over order_status (decline-under-ACTIVE settles failed; confirmed order wins) | `paymentClassification.test.ts:241–287` | **Not ported** — website verdict is order-level only (`payment-flow.test.ts`, `checkout-api.test.ts:202`) | ◐ *(= P1-1, carried)* |
| Bounded self-verification: immediate + [3000,5000,8000], ≤4 reads, hard-cap 15s | `boundedVerification.test.tsx:61`, `verifyDeadline.test.tsx:172` | `payment-flow.test.ts:100–117` (schedule pinned identically; ≤4 reads, never past 15s) | ✅ |
| Drop/terminate: terminal-reason allowlist; late-success `refuse:backend-paid` sticks; client idempotency guard | `dropTerminal.test.tsx`, `failedRetry.test.tsx`, `amountParity.test.tsx` | `payment-flow.test.ts:146–297` (`dropIsSettled`, `makeDropGuard`, `postDropped` never throws, D1 lifecycle, `makeLatePaidGuard`) | ✅ |
| SDK hand-off is advisory, never a verdict; USERDROPPED never asserted; RECONCILE on every drop | `cashfree.test.ts:166–917` (native sheet) | `cashfree-web.test.ts:13–145` (web SDK: `dropStatusForSdk`→RECONCILE; `classifySdkResult` advisory; `launchCashfreeCheckout` never throws) | ✅ *(platform-adapted)* |
| Launch-outcome diag never emits payment_session_id | `cashfree.test.ts:609` | `wallet-api.test.ts:77`, `checkout-identity.test.ts:156` (session id never persisted/surfaced) | ✅ |
| Amount parity: price change mints new ref; unchanged keeps order | `amountParity.test.tsx:188–254` | `payment-contracts.test.ts:55–65` | ✅ |

### 2. Resume / restore (F-2)

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| Resume eligibility (unpaid lane only; blocked>expired; positively-established only) | `resumeEligibility.test.ts:42–108` | `resume.test.ts:26–101` (ported one-for-one, incl. unparseable-expiry refused) | ✅ |
| Resume opens the ORIGINAL session, never api-submit-checkout; shared success/fail lifecycle | `resumePayment.test.tsx:121–868` | Route-level only: `routes.test.ts:275` (summary restores committed allocation), `PaymentResult.dom.test.tsx:44` ("Continue the same order", re-check doesn't pay) | ◐ |
| **Restore cart** (post-once-then-read; matching read = proof; OOS split ≠ failed) | `restoreCart.test.tsx:225–518` | **None** | ○ |
| **Restore stock** (planRestoration; drop zero-stock; never post an empty/all-OOS plan) | `restoreStock.test.tsx:219–588` | **None** | ○ |
| **Unified continue** + coupon reservation survives Outcome B untouched | `unifiedContinue.test.tsx:207–595` | **None** (coupon-survival not asserted web-side) | ○ |
| Email-gate resume window | `emailGateResume.test.tsx:99–296` | `email-gate.test.ts:20–45` (resumable window + encode/parse/store) | ✅ |

### 3. Coupon

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| Expiry mirrors server `validity_till <= today` (local calendar) | `coupon.test.ts:20`, `couponSheet.test.tsx` | `checkout-api.test.ts:257`, `coupon-sheet.test.ts:29` | ✅ |
| Eligibility basis = **pre-coupon** taxable+gst, never payable | `couponBasis.test.tsx:141–271` | `checkout-api.test.ts:33` (couponBasis=round(taxable+gst)), apply posts couponBasis `routes.test.ts:407` | ✅ |
| Apply/remove reaches endpoint with reservation id; remove raises payable by exactly the discount | `couponRemove.test.tsx:270–291`, `checkoutCoupon.test.tsx:118` | `checkout-api.test.ts:72,83`, `routes.test.ts:415,422`, `CouponSheet.dom.test.tsx:85` | ✅ |
| **Below-minimum drop → gates readiness AND names a removable chip** (the bug fixed this session) | `checkoutCoupon.test.tsx:198,265` (AKT-CPNREVAL) | **`routes.test.ts:346` (AKT-CPNDROP)** + `checkout-api.test.ts:56` | ✅ |
| Live applied coupon stops being honoured mid-session → "expired"/below-min distinguished, sends DROPPED reservation | `checkoutCoupon.test.tsx:184–292` | Dropped-coupon surfaced (`checkout-api.test.ts:56`) but **no mid-session reval→drop transition test** | ◐ |
| Ineligible shown discoverable w/ shortfall; win celebration only on confirmed apply | `couponTabs.test.tsx`, `couponWin.test.tsx` | `CouponSheet.dom.test.tsx:37`, `CouponWin.dom.test.tsx:11`, `RewardsTrack.dom.test.tsx` | ✅ |

### 4. Wallet

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| Ledger labels: released hold = "Not charged" NOT "Refunded" | `walletLedgerLabels.test.ts:16` | `wallet-domain.test.ts:13` | ✅ |
| Balance is hold-aware, independent of cart; never surfaces cashfree session id | `walletHistory.test.tsx:80–220` | `wallet-api.test.ts:34–88` | ✅ |
| H2: committed payable backend-stored, survives balance→0; changed basket drops the allocation | `walletResume.test.tsx:169–281`, `reviewWalletRow.test.tsx:184` (AKT-H2UI) | `payment-contracts.test.ts:74`, `checkout-identity.test.ts:165`, `routes.test.ts:285` (held_paise/outstanding) | ✅ |
| Drop/retry: transient refusal must not consume the only attempt | `walletDropRetry.test.tsx:141–298` | `payment-flow.test.ts:151` (transient leaves askable), `wallet-domain.test.ts:88` (single-flight) | ✅ |
| Top-up (api-add-wallet) + topup status | — (app parity) | `wallet-api.test.ts:95–130`, `wallet-domain.test.ts:56–97` | ✅ |

### 5. Order lifecycle (idempotency / channel / lanes)

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| `client_order_ref` idempotency: two Pays on one basket = ONE order; lost-response retry reuses ref; survives cold start | `newOrderIdentity.test.tsx:151–402`, `checkoutIdentity.test.ts` | `checkout-identity.test.ts:33–196`, `routes.test.ts:82–111` | ✅ |
| Changed basket (qty/addr/ship/coupon/price) mints new ref; GST change does NOT | `checkoutIdentity.test.ts:56–170` | `checkout-identity.test.ts:173`, `routes.test.ts:90` (GST-exclusion: verify — see note) | ✅ |
| Terminal flag rotates ref for next same-basket; PAID never terminal; ACTIVE does not flag | `resumePayment.test.tsx` + classification | `terminal-identity.test.ts:67–160` | ✅ |
| Signed identity cookie: fail-closed on secret misconfig; never persists payment_session_id; expired-replay rejected | — (app uses SecureStore) | `checkout-identity.test.ts:59–156`, `routes.test.ts:194–212` (F1/F2/F7) | ✅ *(web-specific, stronger)* |
| Order lanes & failure framing: offline = error NOT empty; failed-refetch never "all paid" | `ordersFailure.test.tsx:125–292` (AKT-ORDFAIL), `orders.test.tsx` | Order **detail** fail-closed `order-detail.test.ts:46`; **no order-LIST screen yet** | n/a *(Orders is a later phase; mirror AKT-ORDFAIL then)* |

### 6. Checkout / cart (grand-total, address, courier, MOV/MOQ)

| Canonical App contract | App `file:line` | Website equivalent | Status |
|---|---|---|---|
| Never recompute money; items − coupon + delivery == total; reconstruct pre-coupon items total | `checkout.money.test.ts:24–127`, `cartBreakup.test.tsx` | `checkout-api.test.ts:33`, `checkout-gate.test.ts:65–170`, `Primitives.dom.test.tsx:12` | ✅ |
| **No minimum-order rule unless the backend publishes one** | `cart.test.ts:51`, `checkout.money.test.ts:55` | Website has an executing **below-MOV → 409** gate `routes.test.ts:153` + below-MOV messaging `RewardsTrack.dom.test.tsx:28` | ⚠ **verify (P3-1)** |
| View-checkout re-read on entry; reservation gates readiness even when get-cart in stock | `cartReview.test.tsx:252`, checkout | `routes.test.ts:323` (AKT-RESVVIEW), `shared-cart.test.ts` | ✅ |
| Pack rule / MOQ (stepper jump; below min removes line) | `cart.test.ts:69,91` | `shared-cart.test.ts:109–150`, `ProductStickyBuy.dom.test.tsx:41–69`, `QuickAdd.dom.test.tsx` | ✅ |
| Serial cart mutations (rapid taps serialised) | `cart.test.ts:100` | `queue.test.ts:8–98` | ✅ |
| Address validation + CRUD + one-default; failure ≠ "no addresses" | `addressValidation.test.ts` | `address-validation.test.ts`, `addresses-api.test.ts`, `AddressesPage.dom.test.tsx:29` | ✅ |
| Delivery: cheapest-first, no pre-selection (New App parity), no "Fastest" badge | — | `delivery-sheet.test.ts`, `DeliverySheet.dom.test.tsx:28` | ✅ |

### 7. Webhook ingestion

| Canonical | Status |
|---|---|
| Server→backend Cashfree webhook handling | **n/a to both client corpora.** Neither the RN app nor the Next.js site tests inbound webhooks — both only *poll* status + reconcile. The webhook/confirm authority is backend (react-api / Cashfree dashboard), audited in **P2**. |

---

## Findings (ranked)

| ID | Sev | Finding | Action |
|---|---|---|---|
| **P3-1** | **MED (parity Q)** | Website enforces an executing **below-MOV → 409** gate (`routes.test.ts:153`) and below-MOV UI messaging, but the New App canonical explicitly asserts **no minimum-order rule unless the backend publishes one** (`cart.test.ts:51`, `checkout.money.test.ts:55`). | Verify whether the react-api `api-view-checkout` response actually carries an order-MOV field the web summary consumes (then it's parity), or whether the website gates on a free-shipping/rewards threshold mislabelled "MOV". Confirm against the live view-checkout payload before P8. If the backend publishes no order-MOV, the website must not block on one. |
| **P3-2** | **MED** | **Resume/restore is the weakest-mapped sub-tree.** The New App has 8 files covering restore-cart (post-once-then-read), restore-stock (planRestoration), unified-continue, and **coupon-reservation survival through Outcome B**; the website has only resume *eligibility* (`resume.test.ts`) + a route-summary touch. | Either (a) port the restore-cart / restore-stock / coupon-survival contracts into vitest, or (b) confirm the website delegates restore entirely to a backend view-checkout re-read (nothing client-side to test) and record that decision. Resolve before the resume UX is exercised in P4/P5. |
| **P3-3** | **MED (shared/honest)** | **No executing end-to-end payment-to-PAID test on either side.** The New App's payment E2E (`test/e2e/*.staging.e2e.test.ts`) is device-gated; the website's `staging-flows.spec.ts` real-payment flows are `test.skip(true)` (need a seeded staging order + Cashfree sandbox). Only "cart survives reload" executes under staging. | P8 (independent QA) must drive a real Cashfree-sandbox checkout to PAID manually on staging and record it — this is the one canonical path no automated suite covers. Keep the skipped specs as the scaffold to un-skip once a seeded order fixture exists. |
| **P3-4** | **LOW** | **Verify-window UI invariants partial.** The website pins the poll schedule and "re-check disables control" (`PaymentResult.dom.test.tsx:63`) but not the New App's verify-seal / countdown / "order saved said exactly once" UI invariants (`verifySeal.test.tsx`, `boundedVerification.test.tsx`). | Acceptable — the money-authority logic is covered and the web verification UX legitimately differs. Add seal-equivalent assertions when the web verification screen is finalised in P5. |
| **P3-5** | **LOW (deferred)** | **Order-list failure framing (AKT-ORDFAIL)** — offline = error not empty; failed-refetch ≠ "all paid" — has no website equivalent because the **orders-list screen is a later phase** (G3.2 Later-C). | Mirror `ordersFailure.test.tsx` when the website Orders list is built. Tracked, not actionable now. |
| **P3-6** | **INFO** | payment_state precedence (P1-1, carried) remains the one logic contract the website simplifies: web verdict is order-level only. | Already logged in P1; low double-charge risk (shared `payment_session_id`). Re-confirm acceptability in P8. |

---

## The preserved baseline (what must stay green)

**Website V2 regression baseline to keep green every change** (established this programme): `npx vitest run` → the ~774 leaves across 79 files above, plus `npm run build` (Next build = typecheck + lint) and `npx playwright test` (hermetic smoke + regression). The staging-gated specs (`AKT_PW_STAGING=1`, `AKT_E2E=1`) are the live scaffold for P8. **New App baseline** (unchanged source of truth): the 248-file Jest corpus, with the canonical clusters enumerated above as the behavioural contract each website change is measured against.

---

## Exit criterion & next phase

**P3 exit criterion — met:** the New App canonical corpus is preserved and catalogued, and every canonical logic contract is mapped to a website equivalent with an explicit status. Three gaps are actionable (P3-1 MOV parity, P3-2 resume/restore coverage, P3-3 the shared end-to-end payment gap); two are low/deferred.

**Next (P4):** Functional audit — walk each primary user journey (browse → PDP → cart → coupon → checkout → pay → resume) on staging against this matrix, confirming the mapped contracts actually hold in the running site and resolving P3-1 (MOV) against the live view-checkout payload.
