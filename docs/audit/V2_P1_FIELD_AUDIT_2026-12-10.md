# Website V2 — Field P1 Audit (two screen recordings, 2026-12-10)

**Branch:** `audit/v2-p1-findings` (off `test-parity`) · **Host observed:** `2.mrtechnobaba.co.in` (staging) · **Account:** demo "satendra", +91 96931 27455

> **UPDATE 2026-12-10 — fixes implemented (approved).** All three behaviours are now corrected on this branch, each ported from the **New App** (source of truth) after inspecting its actual implementation and tests. The two items first logged as working-as-designed observations (OBS-02, OBS-03) were re-scoped by the owner into **parity fixes** and given their own IDs (**AKT-V2-P1-02**, **AKT-V2-P1-03**). See **[Resolution](#resolution-2026-12-10)** at the foot of this file. Backend lifecycle, API contracts and wallet HOLD/SETTLED/RELEASED authority are unchanged; staging + Cashfree sandbox only; not merged, not deployed.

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
| **P1-01** | P1 | Root cause confirmed in code; **FIXED** (commit `b52d19e`) — terminal verdict persisted from two backend-authoritative reads; 11 integration tests. Live staging repro still pending a seeded session. |
| **P1-02** (was OBS-02) | P1 (re-scoped) | **FIXED** (commit `8aaf1b6`) — New-App verify cadence `[3000,5000,8000]`/15s ported; definitive cancel → USERDROPPED. |
| **P1-03** (was OBS-03) | P1 (re-scoped) | **FIXED** (commit `fffe004`) — held wallet money surfaced; never a bare "₹0 available"; wallet-safe assurance. |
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

---

## Resolution (2026-12-10)

All three fixes are on `audit/v2-p1-findings`, one commit each, grounded in the New App (`/Users/chaitanya/Developer/AKT/nextGenApp`, `features/checkout/`). Verification for the whole branch: **Vitest workspace 647 passed / 4 skipped**, `tsc --noEmit` clean, **production build** clean, hermetic **Playwright 18 passed** (staging-flows gated/skipped). Nothing merged or deployed.

### AKT-V2-P1-01 — Terminal verdict now persisted (P1) — commit `b52d19e`

- **Root cause (as logged):** the terminal verdict was never written back to the identity cookie, so `resolveIdentity` reused the dead ref for ≤2 h.
- **New-App source:** `CheckoutContext.tsx` `markIdentityTerminal` — flag the identity terminal ONLY from a backend-authoritative verdict (gateway `TERMINATED`/`EXPIRED`, and the drop endpoint's own `order_terminal` re-read), matching the verdict's `orderId` to the stored one, idempotent, never for PAID.
- **Fix:** new `markIdentityTerminal(orderId, uid)` in `lib/checkout-identity.ts`, called from two server-side, ownership-gated routes — `app/api/payment/status/route.ts` (gateway TERMINATED/EXPIRED) and `app/api/checkout/dropped/route.ts` (drop `order_terminal`). `resolveIdentity` already mints a fresh ref for a terminal identity, so the next same-basket checkout starts a new payable order. Flag-not-clear preserves the PAID identity for `PurchaseTracker`.
- **Regression evidence:** `lib/__tests__/terminal-identity.test.ts` (11 tests) drives the real routes against a signed cookie jar — ACTIVE reuse, TERMINATED/EXPIRED rotate, PAID never flagged, ownership-gated 403, drop-reply path, changed-basket re-key.

### AKT-V2-P1-02 — Cashfree cancel/verify parity (was OBS-02, re-scoped to P1) — commit `8aaf1b6`

- **Behaviour corrected:** the verify cadence was a flat 2s interval; a definitive cancel was treated the same as any exit (blanket RECONCILE).
- **New-App source:** `VERIFY_DELAYS = [3000,5000,8000]` with a hard 15s wall-clock cap (`UI_DEADLINE_MS`); `verdict === 'cancelled'` → `reportFailed`/`USERDROPPED`, every no-verdict exit → RECONCILE.
- **Fix (not a "shortened window"):** `pollOrderOutcome` (`lib/payment-flow.ts`) ported to the `VERIFY_DELAYS` schedule (immediate read then 3s/8s, last gap clamped to the deadline, ≤4 reads); the flat `intervalMs` path kept for the wallet top-up poll. New pure `dropStatusForSdk` (`lib/cashfree-web.ts`) maps the Web SDK's `payment_aborted` (`kind:'aborted'`) → USERDROPPED, everything else → RECONCILE; `runPayment` uses it **after** the authoritative poll, so a paid attempt is never dropped and a late SUCCESS still wins (`refuse:backend-paid`). Never terminates while unresolved; order stays ACTIVE/resumable on window elapse.
- **Regression evidence:** `payment-flow.test.ts` pins the schedule, the read offsets `[0,3000,8000,15000]` and the 4-read bound; `cashfree-web.test.ts` pins the cancel→USERDROPPED / everything-else→RECONCILE mapping (52 tests across the two files, incl. pre-existing).

### AKT-V2-P1-03 — Wallet held-balance experience (was OBS-03, re-scoped to P1) — commit `fffe004`

- **Behaviour corrected:** on re-entry with a wallet hold, V2 showed a bare, misleading "₹0 available" with no explanation.
- **New-App source:** ReviewScreen/StatusScreen wallet rows (AKT-H2UI) — three caption states (`restoring` → protected; `applied/held` → "Applied to this order"; else "₹X available"); never "₹0 available" while money is allocated; hide only on a true zero with no allocation; toggle `disabled` while restoring; the wallet-safe assurance on the unresolved screen; release only on a backend-confirmed terminal.
- **Fix:** summary route surfaces `wallet.held_paise` + `wallet.outstanding` from the committed allocation already restored for a resumed order (type `WalletView` extended). Checkout wallet row rewritten to the three caption states (never bare ₹0), the toggle keys off the server's applied amount and is disabled while a hold resolves (`walletRestoring`, set across `resolveDropped`), and the Place button reads "Continue payment" for an outstanding order. `ProcessingScreen` carries the New App's verbatim "Your wallet money is safe. Any wallet amount reserved for this order will be released if the payment doesn't complete." No new release transition — the hold is backend-owned and released only via the existing drop path, which still refreshes the summary on a confirmed release.
- **Regression evidence:** `routes.test.ts` pins `held_paise`/`outstanding` for an outstanding order and their absence otherwise; `PaymentResult.dom.test.tsx` pins the wallet-safe assurance copy on the processing screen.

### Staging-gated journeys

`test/browser/staging-flows.spec.ts` gains three `AKT-V2-P1-0{1,2,3}` journey tests (gated on `AKT_PW_STAGING=1` + `API_BASE_URL`). The interactive Cashfree-sandbox steps remain documented skips pending a seeded staging order + session, matching the file's existing pattern.

### Boundaries honoured

Backend remains the sole authority for PAID and terminal status; no new wallet-release transition; no change to shared backend payment-lifecycle logic or API contracts; no client-trusted payment/terminal status (both P1-01 writers are backend-authoritative, ownership-gated reads); staging + Cashfree sandbox only; all New-App business rules preserved. Not merged, not deployed.

---

## Field-reported follow-ups (2026-12-10, same branch `audit/v2-p1-findings`)

Two defects reported from staging (`2.mrtechnobaba.co.in`) after the three P1 fixes above: a Wallet
"Sign in" prompt on a valid session (screenshot), and a checkout delivery/price behaviour "not the same
as the New App" (video). Both reproduced and fixed; New App (`/Users/chaitanya/Developer/AKT/nextGenApp`)
is the behavioural source of truth. Verification for the branch after these two: **Vitest 658 passed /
4 skipped**, `tsc --noEmit` clean, **production build** clean. Issue 2 reproduced live on the local dev
server (this branch) against the staging backend with a dev-login test account. Nothing merged or deployed.

### AKT-V2-P1-04 — Account surfaces showed "Sign in" on a valid session (P1) — commit `ce2a1b7`

- **Reported:** after signing in, opening the Wallet still showed "Sign in to see your wallet balance and
  add money" despite a live server session (screenshot, `/account/wallet`).
- **Root cause:** ~9 account sub-pages decided "guest" from the cart's login `mode === 'server'`, which can
  freeze at `'guest'` after a sign-in on another screen or a cached/bfcache return. The account **hub**
  (`app/account/page.tsx`) was already fixed for this by trusting `/api/auth/session`; the sub-pages were not.
- **New-App source:** the account surfaces trust the server session / a 401 from their own authed endpoint —
  never a cached client login flag — to decide signed-out.
- **Fix:** each surface's own authed endpoint already reports a 401 as 'guest', so always attempt the load
  and let the 401 be the only guest signal (`mode` kept as a re-sync dependency for instant login/logout).
  Pages: Wallet (`WalletScreen.tsx`), Orders list, Buy again, Addresses (now reads 401 as guest instead of
  gating the UI on `mode`), Support new/requests/request-detail, Delete (reads `/api/auth/session` as it has
  no data endpoint), and the Wishlist provider (`lib/wishlist.tsx`). The hub and order-detail were already correct.
- **Regression evidence:** `components/account/wallet/__tests__/WalletScreen.dom.test.tsx` (3) — a stale
  `mode:'guest'` with a 200 endpoint renders the wallet (not the sign-in prompt), a real 401 renders the prompt,
  and the signed-in path still works.

### AKT-V2-P1-05 — Checkout showed a delivery charge before a courier was chosen (P1) — latest commit on `audit/v2-p1-findings`

- **Reported:** "Delivery address selection is not working properly and the behaviour is not the same as the
  New App" (video). Reproduced on the dev server against staging: the price panel showed **"Delivery charge
  ₹99"** and a shipping-inclusive **Total ₹39,084** while the Delivery-option row and the pay button still read
  **"Select delivery option"** — a self-contradictory screen. Changing the delivery address reset the courier
  choice but the panel kept showing the stale ₹99.
- **Root cause:** the checkout summary route defaults to the **first** courier when no `shipping_method` is
  passed and bakes its charge into `display.shipping`/`grand_paise`. V2's price panel rendered those figures
  verbatim, so the charge appeared before the customer had chosen — while the pay button correctly gated on the
  explicit choice.
- **New-App source:** `features/checkout/DeliveryOptions.tsx` ("nothing is pre-selected … **no charge appears
  anywhere until they have made it**") and `ReviewScreen.tsx` (delivery line is `c.option ? money(charge) : '—'`;
  the payable comes from the cart until a courier is chosen; note "Delivery charge is added once you choose a
  courier").
- **Fix:** new pure helper `checkoutDisplayPricing` in `lib/checkout-gate.ts` is the single source of truth for
  the delivery row + headline total. Until a courier is chosen it returns `deliveryChargePaise: null` (row shows
  "—") and a **shipping-excluded** total (`grand − shipping`), and the summary cards show "Delivery charge is
  added once you choose a courier"; once chosen (or when there are no options to choose), every figure is the
  server's own, wallet split included. `app/checkout/page.tsx` now derives `payOnline`/`payLabel` and both
  delivery rows from the helper. No change to `shipping_method` selection, re-pricing, order placement, wallet or
  coupon logic — presentation only.
- **Regression evidence:** `lib/__tests__/checkout-gate.test.ts` gains 9 cases pinning: unchosen → no charge +
  shipping-excluded total (even with the wallet toggle on), chosen → server figures, free courier → 0 (renders
  "Free"), wallet split → online remainder + "Pay online", resumed-order wallet, and the no-summary fallback.
  Verified live end-to-end (unchosen → "—"/₹38,985; chosen Borzo → ₹99/₹39,084; address change → resets cleanly).

### Boundaries honoured

No change to backend contracts, the courier/shipping API, order placement, or wallet/coupon lifecycle; both
fixes are client presentation + the auth-signal source. New-App business rules preserved. Not merged, not deployed.

---

## Field-reported follow-up (2026-12-11, same branch `audit/v2-p1-findings`)

### AKT-V2-P1-06 — Wallet not reflected in the total before a courier is chosen (P1, regression of P1-05) — latest commit on `main`

- **Reported (staging video, `2.mrtechnobaba.co.in`):** with the wallet toggled on, the row read
  "₹1,000 from wallet · Applied to this order" but the Price details showed **no "Paid from wallet" line**
  and the Total stayed **₹16,985** — the ₹1,000 only appeared **after** a courier was chosen (then
  "Paid from wallet −₹1,000 / Pay online ₹16,084"). "Wallet amount is not reflecting."
- **Root cause:** the first P1-05 cut of `checkoutDisplayPricing` suppressed the wallet entirely while
  `!deliveryChosen` (`showWalletApplied: false`, total = goods with no wallet deduction). That over-reached:
  only the DELIVERY charge is unknown before a courier is picked — the wallet applies to the **goods total**,
  which is known. So the toggle said "Applied" while the panel ignored it.
- **New-App source:** `ReviewScreen.tsx` renders the wallet line on `showWalletRow && c.walletOn` — **not**
  gated on `c.option` (the chosen courier). Only the delivery line is `c.option ? money(charge) : '—'`.
- **Fix:** the `!deliveryChosen` branch of `checkoutDisplayPricing` now reflects the wallet: delivery stays
  "—", but it shows "Paid from wallet −₹X" and subtracts the applied wallet from the goods total (capped at
  the goods total so a wallet larger than the goods can't drive it negative). The chosen-state branch is
  unchanged. Verified live on the dev server (staging backend): unchosen + wallet → delivery "—", −₹1,000,
  **₹15,985**; chosen Borzo + wallet → ₹99, −₹1,000, **₹16,084**.
- **Regression evidence:** `lib/__tests__/checkout-gate.test.ts` — the prior "no premature wallet math" case
  is replaced by "UNCHOSEN reflects the wallet" (delivery null, total = goods − wallet, row shown, label
  "Pay online"), plus a wallet-OFF case and a wallet-larger-than-goods cap case. Vitest 660 pass / 4 skip,
  tsc clean, production build clean.
