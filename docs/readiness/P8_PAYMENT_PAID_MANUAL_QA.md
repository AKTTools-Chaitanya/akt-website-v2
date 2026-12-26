# P8 · G2 — Payment-to-PAID: Human Manual Acceptance Test (Runbook)

**Why this is manual:** this is the one acceptance test the automated programme could not execute. It requires **placing a real order** (the agent's test-account constraint forbids it), and **staging has no Cashfree-reconciliation cron** (P2-2 — that job is production-only), so a placed order will not auto-transition to PAID on staging without a controlled trigger. Everything *around* PAID is already verified in code + tests (classification, bounded poll, `paid === order_status==='PAID'` gate, GA4-only-on-PAID + dedup, idempotent place path, "never says paid" processing UI). **This run verifies only the live end-to-end transition.**

**Owner:** a human QA/ops engineer who knows the staging backend's reconcile invocation.
**Environment:** Website V2 staging `https://v2.mrtechnobaba.co.in` → backend `mrtechnobaba.co.in` (react-api), **Cashfree SANDBOX**. **Do not run against production.**
**Account:** test account (phone `9693127455`, OTP `123456`, name "satendra").
**Instrument:** a Cashfree **sandbox** test instrument only (Cashfree's published test UPI / test card for the sandbox environment) — never a real card or UPI ID.

---

## Pre-flight

- [ ] Confirm the backend in use is the **staging** react-api (`mrtechnobaba.co.in`), not `akinfotools.com`.
- [ ] Confirm Cashfree is in **sandbox/test** mode for staging (`cashfreeMode` test; test keys).
- [ ] Know the **staging** reconcile trigger before you start: staging's crontab runs only walletholdworker + accountdeletionworker + couriercron — it has **no** scheduled `updateCashfreeTransactionId`. Identify the one controlled way to run that reconcile for the **staging** DB (manual CLI against the staging docroot). Do **not** touch the production docroot/cron.

## Execute

1. [ ] Sign in to `v2.mrtechnobaba.co.in` as the test account (OTP `123456`).
2. [ ] Build a cart **above MOV**, select an address + delivery option, proceed to checkout.
3. [ ] Place **one** order and complete payment with the Cashfree **sandbox** test instrument (choose the test "success" path).
4. [ ] Note the `order_id` / `client_order_ref` shown.

## Verify — order birth (immediately after place)

- [ ] Order row written with **`platform='m'`**, **`mobile_app_order=1`**, and a **`client_order_ref`** (the web idempotency marker that distinguishes it from an App order).
- [ ] `order_status` is the pre-reconcile state (ACTIVE/pending), **not** yet PAID — the website `PaymentResult` shows a *processing* screen that **never claims "paid"** and offers a re-check (disabled while re-checking).
- [ ] The website has **not** fired a GA4 `purchase` event yet (fires only on confirmed PAID).

## Verify — reconciliation (after the controlled staging trigger)

5. [ ] Run the staging reconcile once (controlled). Then:
- [ ] `order_status` → **`PAID`**; `transaction_id` back-filled (confirms the web order passes the `platform='m' AND mobile_app_order=1` back-fill gate — the OQ-1 resolution).
- [ ] If wallet was used: the HOLD is **settled/consumed**, not left dangling (walletholdworker path).
- [ ] **Invoice number** assigned (`assignInvoiceNumber`).
- [ ] **Shipping/Shiprocket** projection advances (may be its own cron cadence).
- [ ] **`orders_v2` projection** indexes the order and tags its source channel correctly (web).

## Verify — website reflects PAID

6. [ ] Re-check / reload the `PaymentResult` → shows **PAID / success**.
- [ ] The GA4 `purchase` event fires **exactly once** (re-check or reload does **not** double-fire — persistent dedup per `transaction_id`).
- [ ] The order appears in the account **Orders** list with the correct status and invoice.

## Negative / idempotency spot-checks (optional but recommended)

- [ ] Re-submitting the same checkout (same basket) does **not** create a second order (idempotency / `client_order_ref`).
- [ ] A declined **sandbox** instrument: order stays recoverable; the UI does not claim a false failure *or* a false success. (Note the known P1-1 deferral: a declined card currently reads as *resumable* rather than "failed — retry"; conservative — the same `payment_session_id` means Cashfree won't double-charge.)

---

## Record the result

- **PASS** only if every box in "reconciliation" and "website reflects PAID" is ticked. Attach the `order_id`, the DB field snapshot (platform/mobile_app_order/order_status/transaction_id/invoice_number), and the GA4 event count.
- **Anything unticked = the gate is not met** — report back; do not mark G2 PASS on a partial run ("a test not executed is BLOCKED, not PASS").

Feeds **P9** (production gate): G2 must read PASS before 100% rollout.
