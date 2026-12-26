# V2 Customer-Journey Acceptance Test — Release Readiness

**Date:** 2026-12-11 · **Build under test:** `sha-b048e3b` (deployed on staging; P1-10/11/12 included)
**How executed:** local dev server running the same committed `main` code, pointed at the **staging** backend
(`mrtechnobaba.co.in`, Cashfree **sandbox**), signed in as satendra (207484). New App
(`/Users/chaitanya/Developer/AKT/nextGenApp`, `src/features/checkout/`) + its tests = expected-behaviour reference.
No changes made. No deploy, merge or PR. No production access. No real payments.

## Verdict: **READY for staging sign-off** on the web-checkout scope.
7 of 8 journeys **PASS**. J4 passes on all code/safety properties; its settlement + late-webhook legs are
**BLOCKED on staging by design** (staging has no Cashfree webhooks + flat courier) and need a device sandbox
E2E. **No new defects found.** Two **by-design divergences** from the New App (payment-recovery UX) are
documented, already scoped as "later phases" — not acceptance blockers.

## Automated gates
- **TypeScript:** `tsc --noEmit` clean.
- **Unit/integration:** **Vitest 666 passed / 4 skipped** (67 files).
- **Production build:** clean (exit 0).

---

## Journey results

### J1 — Sign-in + My Account authentication state → **PASS**
- **Steps:** dev-login → `/api/auth/session` → `/account`, `/account/orders`, `/account/addresses`.
- **Expected (New App):** authed session; account hub + sub-pages show the user's data, not a sign-in wall.
- **Actual:** session `authenticated:true`, user "satendra"; hub shows name/phone/email + full nav; orders and
  addresses render authed. Addresses shows **one** "Default" badge (P1-12).
- **Evidence:** session JSON `{authenticated:true, user:"satendra"}`; cart `logged_in:true, count:3, wallet 100000`.

### J2 — Delivery address selection + checkout parity → **PASS**
- **Steps:** `/checkout` → confirm auto-selected default address → open courier dialog → choose Borzo.
- **Expected:** before a courier, delivery shows unpriced and total = goods − coupon; after, delivery charge
  shows and total adds it; pay button gated until a courier is chosen (New App ReviewScreen).
- **Actual:** pre-courier Total ₹16,985 with "Delivery charge is added once you choose a courier"; after Borzo,
  Delivery ₹99, **Total ₹17,084** (17,085 − 100 + 99), caption → "Confirmed by AKT before payment", button
  enables "Select delivery option" → "Place order". Address drawer shows one Default badge (P1-12).

### J3 — Full + partial wallet payment → **PASS (partial live) / PASS-by-unit-test (full cover)**
- **Steps:** on a chosen-courier order (₹17,084), toggle "Use wallet balance" on (wallet ₹1,000 < total).
- **Expected:** `applied = min(1000, 17084) = 1000`; headline becomes the online remainder; "Paid from wallet"
  line shows (New App partial split).
- **Actual (partial, live):** "Paid from wallet −₹1,000" row; headline flips "Total amount" → **"Pay online now"
  ₹16,084**; "₹1,000 from wallet · Applied to this order". Summary API: `applied 100000 / online 1608400 /
  combined_enabled true`.
- **Full cover (wallet ≥ total):** headline ₹0 / "To pay" / row shown — verified by unit test
  `checkout-gate.test.ts` (P1-07). **BLOCKED live:** no customer/cart combination on staging where wallet ≥ order
  (fixed ₹16,985 cart, ₹1,000 wallet); not reproducible without mutating customer data.

### J4 — Cashfree success / cancel / retry / late-success → **PASS (code + New-App parity); live settlement BLOCKED on staging**
Grounded in a file:line comparison of both codebases (New App = source of truth).
- **Success → MATCH.** Both treat the SDK result as advisory and confirm via a backend status poll
  (`/api/payment/status` → backend `order_status PAID`); V2 `payment/status/route.ts:40`, verify window 15s with
  delays [3000,5000,8000] matching New App. No client claim ever renders PAID.
- **Cancel/dismiss → money MATCH.** Order stays unpaid (`order_status=0`), USERDROPPED posted, backend
  independently re-reads before releasing the hold. *Minor UX divergence:* New App returns to the Checkout form;
  V2 parks on a ProcessingScreen "Continue payment". Not a money/safety issue.
- **Retry/resume → REAL by-design divergence.** New App offers "Continue payment" from My Orders; **V2 order
  detail is read-only by design** (`OrderDetailView.tsx:10-15`, "payment recovery is a later phase"). **Confirmed
  live:** `/account/orders/2074841796931682` shows "Payment pending · Nothing has been charged yet" and **no
  resume control**. V2 resume = in-session sessionId, or re-entering `/checkout` with the same basket (client ref
  reuse — no duplicate order).
- **Late success → safety MATCH.** Backend is sole authority; V2 `dropped/route.ts` default RECONCILE "asserts
  nothing; a late SUCCESS always wins"; PAID/EXPIRED/TERMINATED are final, never re-polled; order detail reflects
  the backend paid flag on revisit. *Gap (not money):* V2 has no New-App-style re-ask once the customer has LEFT
  checkout — a late PAID surfaces only on revisiting order detail.
- **BLOCKED (live, by environment):** actual settlement, hold release, and late-webhook timing are decided by the
  shared PHP backend; **staging runs no Cashfree webhooks**, so these transitions cannot be exercised here. They
  need a device sandbox E2E (akt-sandbox-e2e-recipe). I did **not** fabricate a successful payment reproduction.
- **Safety audit:** no path trusts a client-submitted payment/terminal status; browser sends a *selection* not a
  price; status/dropped act only on the session's signed, user-bound identity cookie. Wallet HOLD/SETTLED/RELEASED
  is backend-owned in both; neither client creates or releases a hold.

### J5 — Account data protection after logout + browser Back → **PASS (critical)**
- **Steps:** view `/account/wallet` (balance ₹1,000 + history visible) → "Log out" (→ home, `authenticated:false`)
  → browser **Back** to `/account/wallet`.
- **Expected:** restored page must NOT reveal the previous user's data; it must re-gate.
- **Actual:** page shows **"Sign in to see your wallet balance and add money."** — **no balance, no history**. The
  bfcache re-gate (P1-09 `useRevalidateOnRestore`) fired on `pageshow`. Same hook now covers orders, addresses,
  buy-again, support, wishlist.

### J6 — Address loading errors + retry → **PASS (by test)**
- **Expected:** backend 5xx / offline → error state with Retry (not an "empty" state); 401 → sign-in; 200-empty →
  empty state.
- **Actual:** `AddressesPage.dom.test.tsx` — **4/4 pass** (5xx→error+Retry, offline→error, empty→empty,
  401→sign-in). **BLOCKED live:** a backend 5xx can't be forced on healthy staging; the distinct error vs empty
  states (P1-08) are proven by the DOM suite and the deployed chunk carries the "load your addresses" copy.

### J7 — Coupon + delivery charge + wallet interactions → **PASS**
- **Actual:** D2MINHIGH −₹100 applied ("Saved ₹100 · Applied to this order · REMOVE"); with Borzo +₹99 and wallet
  −₹1,000 all three stack correctly: 17,085 − 100 + 99 − 1,000 = **₹16,084** online. Wallet caption is the clean
  "₹1,000 available" (P1-10 — the false "usable only when it covers the full order" clause is gone).

### J8 — Resumed orders + wallet contribution display → **PASS (unit test + live API parity); resumed branch BLOCKED live**
- **Expected (New App):** a resumed same-basket order shows the committed/held wallet via `committedWallet`;
  fields `held_paise`/`outstanding`/`applied_paise` map to the New App allocation; captions ported verbatim.
- **Actual (live API):** `wallet` exposes `applied_paise / available_paise / online_paise / held_paise /
  outstanding / combined_enabled`, matching the New App 1:1 (agent-verified file:line). The P1-11 resumed-row
  behaviour (show "Paid from wallet" when `walletOutstanding` even with the toggle off) is verified by unit test.
- **BLOCKED live:** staging returns `held_paise:0, outstanding:false` for this basket — no active hold is tied to
  the live cart (no webhook/hold machinery on staging), so the resumed-outstanding branch is not exercisable live.
  Order detail for an unpaid wallet order correctly shows "Nothing has been charged yet" (hold reflected in wallet
  history as "Not charged", not as a charge).

---

## Divergences from the New App (all documented; none acceptance-blocking)
| # | Area | New App | V2 | Class |
|---|------|---------|----|-------|
| 1 | Resume unpaid order from My Orders | "Continue payment" on order detail | Order detail read-only; resume via same-basket checkout re-entry | **By design** (later phase) |
| 2 | Late-paid nudge after leaving checkout | Re-asks backend on a resting screen | Surfaces only on revisiting order detail | **By design** (later phase) |
| 3 | Cancel destination | Return to Checkout form | ProcessingScreen "Continue payment" | Minor UX; money identical |

## Remaining open (from the prior sweep, unchanged — not retested here)
C-4 latent "Free on unserviceable" guard (unreachable on staging); A-5/A-7 minor offline copy; A-6 orders filters
(enhancement); backend two-`is_default` **data** cleanup (warehouse/admin team).

## Cannot be validated on staging (environment limit, not a defect)
Real Cashfree settlement, wallet hold release, late-webhook reconciliation, and full-wallet-cover payment. These
require a device sandbox E2E run; staging has no webhooks and a flat ₹99 courier.
