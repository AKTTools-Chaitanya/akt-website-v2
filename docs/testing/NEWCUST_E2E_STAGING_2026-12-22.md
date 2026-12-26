# Fresh New-Customer E2E — Staging — 2026-12-22

Two-isolated-account testing on `v2.mrtechnobaba.co.in` (staging) + Cashfree **sandbox**.
Every claim below is backed by a direct read of the staging DB (`akinfotools-staging`), not by UI screenshots alone.

## Test identities (final)
The originally requested `1234567890` / `1234567891` are **incompatible with the website login**,
which validates the Indian mobile format `/^[6-9]\d{9}$/` (`components/LoginModal.tsx:134`) — a number
starting with `1` is rejected client-side before it ever reaches the backend. With your approval the pair
was switched to verified-unused, valid-format synthetic numbers:

| Role | Number | Status |
|------|--------|--------|
| Claude automated testing | **9111100001** | Registered → customer **227577** |
| **Reserved for your independent validation** | **9111100002** | **Untouched** (0 customer / 0 temp / 0 cart) |

## Staging code change (authorized Option A — minimal, reversible, staging-only)
File: `.../react-api/controllers/User.php` (staging docroot only; production has its own file and runs `WEB_ENVIRONMENT='live'`, so it is unaffected).

Three localized edits, each re-gated on `WEB_ENVIRONMENT==='staging' && AKT_TEST_OTP_ENABLED===true` (fail-closed):
1. `mobileotplogin_post` condition → `in_array($user_phone, array('9693127455','9111100001','9111100002'), true)` sets `$otpCode='123456'`.
2. `mobileotplogin_post` dispatch → for those numbers, `$__otpChannel='test'` and `akt_otp_dispatch()` is **skipped** (no SMS, no WhatsApp).
3. `resend_otp_post` dispatch → same skip for those numbers.

`php -l` clean. **No DB records modified by the edit.** Backups (newest = live-before-swap):
- `User.php.bak-testotp-20261222-082052` — pristine original (full rollback).
- `User.php.bak-testotp-swap-20261222-083029` — after step above, before the number swap.

**Verified no external send:** direct API call to `api-mobile-login` for both 9111100001 and (pre-swap) 1234567890 returned `"delivery_channel":"test"`, and the temp row received `otp_code=123456`.

## Phase 1 — Preflight (verified)
- `akt_customer_tbl`: both target numbers absent before registration.
- `WEB_ENVIRONMENT='staging'`, `AKT_TEST_OTP_ENABLED=true` confirmed; `otp_whatsapp_primary=0`.

## Phase 2 — Registration via the real website flow (verified)
- Guest visit → added UNIVERSAL ORIGINAL POWER CABLE (pid 3797, ₹69) to a **guest** cart (`akt_cart_tbl` id 10552982, blank user_id, session `w_de61060c-…`).
- Sign-in → OTP `123456` accepted → new-customer email step → `claude.qa.9111100001@example.com` (`@example.com` is RFC-undeliverable).
- **New customer created:** `akt_customer_tbl` id **227577**, phone 9111100001, created 14:02:08.
- **Guest→account cart migration:** the **same** cart row (id 10552982) re-keyed to the account email, `user_session` cleared to NULL — in place, **no duplicate line**.
- Clean initial state: 0 orders, 0 addresses, 0 wallet rows.

## Phase 3 — Checkout E2E up to (not into) Cashfree (verified)
- Cart qty increment: cable → qty **2** → DB shows the single row at qty **2** (no multiplication, no duplicate line).
- Second line added: DCSD IPHONE SOFTWARE CABLE (pid 1210, ₹1,198) to clear the **₹699 MOV**.
- Address created: `akt_customer_address_tbl` id 640856 (Claude QA Tester, Bengaluru East 560001).
- Delivery: Borzo ₹99. Customer-facing payable: **₹1,435**.
- Order placed → **Cashfree sandbox page reached** (AKINFO TOOLS PRIVATE LIMITED, ₹1,435). **Stopped here — no payment details entered.**

### The payable-integrity assertion (the point of the exercise) — PROVEN
`order_id 2275771797928513`

| Source | Value |
|--------|-------|
| Customer-facing (checkout + Cashfree page) | ₹1,435 |
| Backend `akt_checkout_tbl.order_value` (both lines) | 1435.00 |
| Cashfree `order_amount` (stored response) | 1435 INR |

Line detail: pid 3797 qty **2**, pid 1210 qty **1**; `shipping=99.00`; `order_status=0` (unpaid birth state); `cashfree_order_status=ACTIVE` (still payable); cf_order_id 1488819016542588928; customer_id 227577; customer_phone 9111100001. **The customer-facing payable equals the backend-committed payable equals the Cashfree amount.**

## Verified / Assumed / Untested
**Verified (DB-backed):** OTP bypass + zero external dispatch; new-customer registration; guest→account cart migration; cart qty integrity; address creation; order line qtys & amounts; payable chain (customer == backend == Cashfree); order birth state; reserved/protected numbers untouched.

**Assumed (not independently re-proven this run):** that `smssend()` no-ops on staging for non-allowlisted handsets — now moot for test numbers because dispatch is skipped entirely (`channel=test`).

**Untested (out of scope / blocked):**
- Payment completion + UPI/card round-trip — barred for Claude; this is **your** step.
- Post-payment behaviour: cart clearing, `order_status`/`payment_status` transition, and the **cart-qty-after-return** behaviour from the original forensic concern — all require a completed payment.
- Wallet ledger/holds — account has no wallet balance; not exercised.
- Coupon reservation — no coupon applied this run.

## Protected numbers (confirmed)
- **9111100002** (your reserved): 0 customer / 0 temp / 0 cart — never touched.
- **1234567891** (original reserved): never registered.
- **9693127455**: pre-existing row only; no writes issued against it.
- Disclosure: the stale `1234567890` temp row (id 50580, pre-existing since 2025) received `otp_code=123456` from a pre-swap verification call; left as-is (abandoned OTP attempt, not a customer).

## Next steps for your independent validation
1. The staging OTP test-list now accepts **9111100002** with code **123456**, dispatch skipped. You can register/sign in with it exactly like a normal customer.
2. To exercise the full payment round-trip (incl. the post-return cart behaviour), complete a Cashfree **sandbox** payment — either on the live order already created for 9111100001 (₹1,435, still ACTIVE) or on your own 9111100002 run.
3. To roll the OTP change back entirely: restore `User.php.bak-testotp-20261222-082052` over `User.php`.
