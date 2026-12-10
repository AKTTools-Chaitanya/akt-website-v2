# Website V2 — Field P1 Audit (two screen recordings, 2026-12-10)

**Branch:** `audit/v2-p1-findings` (off `test-parity`) · **Host observed:** `2.mrtechnobaba.co.in` (staging) · **Account:** demo "satendra", +91 96931 27455 · **No fixes applied — analysis only, awaiting approval.**

Two recordings were analysed frame-by-frame (1 fps contact sheets). Both show the **same order id `2074841796872346`** and the same 3-item basket (JTX XD-6 ₹89, 2UUL MT30 ₹998, SOPTOP microscope ₹37,998; D2MINHIGH −₹100; grand ₹38,985; +₹99 Borzo; −₹1,000 wallet → **₹38,084 to pay online**).

| Rec | Wall-clock | Viewport | What happens |
|---|---|---|---|
| **R1** | 10:16–10:17 | 1080px wide | Cart → checkout → wallet+Borzo → **Place order → "Placing…" → "Order reserved — payment not started"** (Cashfree never opens). Screen persists; user backs out to cart (still 3 items). |
| **R2** | 08:42–08:43 | 396px wide | Same basket → Place order → **"Opening secure payment…" → Cashfree page DID open** (₹38,084, UPI/Card/Wallet/NetBanking) → user leaves (Cashfree "Leaving Checkout?") → **"Confirming your payment…" (~15 s) → "Order closed"** → Back to cart → wallet shows **₹1,000 again**. |

R2 (08:42) precedes R1 (10:16) by ~94 min. **This ordering is the crux of the primary defect.**

---

## Defect register

### AKT-V2-P1-01 — Terminal order's `client_order_ref` is reused for up to 2 h, making a basket un-payable ("payment not started")  ·  **P1**  ·  **CONFIRMED (code)**, live-repro pending

- **Recording/timestamp:** R1 @ 10:16 (the failure); R2 @ 08:42 (the precondition — same order `2074841796872346` closed there).
- **Page/component:** `app/checkout/page.tsx` → `SessionMissingScreen` (`components/checkout/PaymentResult.tsx:136`); identity in `lib/checkout-identity.ts`; placement in `app/api/checkout/place/route.ts`.
- **Steps to reproduce:**
  1. With a stable basket, Place order and open the Cashfree page.
  2. Leave Cashfree without paying; let V2 resolve to **"Order closed"** (order now terminal on the backend).
  3. Within ~2 h, **without changing the basket**, go to checkout and Place order again.
  4. → **"Order reserved — payment not started."** Repeats on every retry until the basket changes or ~2 h passes.
- **Expected:** Once an order is terminal, the next same-basket checkout mints a **fresh** `client_order_ref` and starts a new payment session (as `resolveIdentity` already does when `existing.terminal === true`, `lib/checkout-identity.ts:233`).
- **Actual:** The identity cookie is **never marked terminal**. `resolveIdentity` sees `terminal !== true`, treats it as `sameBasket`, and reuses the dead ref + `orderId 2074841796872346`. `api-submit-checkout` (AKT-APPIDEM) returns the **existing terminal order with no live `payment_session_id`** → `submitCheckout` yields `paymentSessionId: null`, not `alreadyPaid`, no `recovery` → place route returns `ACTIVE`/`session_id: null` → `SessionMissingScreen`.
- **Suspected root cause (confirmed by code):** The terminal verdict is produced **client-side** by `pollOrderOutcome` (`lib/payment-flow.ts`) and rendered as `TerminalScreen`, but **nothing writes `terminal: true` back to the identity cookie, and `clearIdentity()` runs only on `alreadyPaid`** (`app/api/checkout/place/route.ts:139,150`). The `CheckoutIdentity.terminal` field exists and is documented as "set only on a CONFIRMED terminal verdict (Group 2)" (`checkout-identity.ts:50`) — **the Group-2 write was never wired.** Cookie TTL is 2 h (`checkout-identity.ts:31`); R2→R1 is 94 min, so the stale ref is still live and reused.
- **Relevant files:** `lib/checkout-identity.ts` (resolveIdentity/writeIdentity/terminal), `app/api/checkout/place/route.ts` (only writeIdentity site), `app/checkout/page.tsx` (poll → TerminalScreen, no persist-back), `lib/payment-flow.ts` (classify/poll), `lib/checkout-api.ts` (submit returns null session for the dead order).
- **Blast radius:** Any customer who abandons a Cashfree payment and retries the **same** basket within 2 h. A trivially frequent path (user changes their mind on the payment page, comes back). Mitigations that mask it: changing qty/address/coupon/wallet **re-keys** and mints a fresh ref, so intermittent reports are expected. **Not** a backend change — fixable entirely in V2.
- **Existing test should have caught it?** Partially. `PaymentResult.dom.test` covers that `SessionMissingScreen` renders and "re-check never pays", and `checkout-identity.test` covers `resolveIdentity` minting on a *stored* `terminal: true`. **The gap:** no test asserts that a **terminal poll outcome persists `terminal`/clears identity**, so the same-basket retry rotates the ref. That integration seam is untested because the wiring is absent.

### AKT-V2-OBS-02 — "Confirming your payment…" holds ~15 s after abandoning Cashfree before "Order closed"  ·  **P3**  ·  working-as-designed (flagged)

- **Recording:** R2 @ 08:43. **Component:** `app/checkout/page.tsx` + `pollOrderOutcome`.
- **Actual/root cause:** `VERIFY_WINDOW_MS = 15_000`, `VERIFY_INTERVAL_MS = 2_000` (`lib/payment-flow.ts:19-20`). After the user leaves, the backend order isn't terminal **yet** (closed by the sweeper), so the poller runs the full 15 s window before showing the terminal screen. It is a **UI window, not a payment timeout** — money-safe. Cost is perceived latency only.
- **Not a correctness bug.** Optional improvement: on an explicit user-cancel, fire the already-built `postDropped` RECONCILE (`lib/payment-flow.ts`) so a demonstrably-dropped order closes promptly instead of waiting the window. Discuss before touching — it's payment-path adjacent.

### AKT-V2-OBS-03 — Wallet shows "₹0 available" on checkout re-entry while an order is reserved  ·  **P3**  ·  working-as-designed (UX wrinkle)

- **Recording:** R2 (mid), then wallet returns to ₹1,000 after "Order closed".
- **Root cause:** `viewCheckout` reads the **backend** `wallet_amount` (`lib/checkout-api.ts:141`). While an order holds the wallet, the backend reports the reduced/zero available balance (HOLD); on terminal closure the hold releases and it returns to ₹1,000 — exactly as observed. This is the backend-authoritative wallet HOLD/RELEASE, **not** a V2 bug.
- **UX wrinkle:** a customer re-entering checkout sees "₹0 available" with no explanation and may think their money vanished. Candidate copy-only improvement (e.g. "₹1,000 held by your in-progress order"). No logic change.

### AKT-V2-OBS-04 — Cart retains items after a reserved-but-unpaid order  ·  not a defect

- The cart is intentionally preserved while no payment completed; `SessionMissingScreen`/`TerminalScreen` route back to cart. Clearing would lose the basket for a customer who hasn't paid. Expected.

---

## Confirmed vs unconfirmed

| ID | Severity | Status |
|---|---|---|
| **P1-01** | P1 | Root cause **confirmed in code** (terminal verdict never persisted → ref reuse). Live staging reproduction **pending** (needs a logged-in session + two checkout rounds on the sandbox). |
| OBS-02 | P3 | Confirmed working-as-designed (15 s UI window). |
| OBS-03 | P3 | Confirmed working-as-designed (backend wallet hold). |
| OBS-04 | — | Not a defect. |

## Recommended fix (P1-01) — V2-only, no backend change

When an order resolves **terminal** (`TERMINATED`/`EXPIRED`) via the poller, persist that verdict to the checkout identity so the next same-basket checkout rotates the ref. Two options:
1. **Mark terminal:** a small server action / route that calls `writeIdentity({ ...identity, terminal: true }, uid)` when the client observes a terminal outcome for the stored `orderId` (preferred — keeps the recovery breadcrumb; `resolveIdentity` already honours it).
2. **Clear identity:** call `clearIdentity()` on terminal (simpler; loses the resume breadcrumb, which is moot once terminal).

**Regression tests to add (would have caught it):**
- Integration: terminal poll outcome → identity persisted `terminal: true` (or cleared) → `resolveIdentity` on the unchanged basket returns `sameBasket: false` with a **new** `ref`.
- Route test: `place` after a terminal order on the same basket mints a fresh ref and does **not** return a null session for a reused dead ref.
- A Playwright/staging gated flow: place → abandon → terminal → re-place same basket → **not** `SessionMissingScreen`.

**Boundaries:** fix lives in `checkout-identity` persistence + the checkout page's terminal handler; **no** change to `api-submit-checkout`, wallet/coupon, or the order lifecycle. Awaiting approval before implementing.
