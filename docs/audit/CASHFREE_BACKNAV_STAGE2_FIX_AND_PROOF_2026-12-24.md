# Cashfree Back/close — Stage 2 fix and proof (2026-12-24)

Branch `staging/parity-59-60`. Sandbox only. No production, no commit/push/merge. This documents the
Stage 2 fix for the original defect (open Cashfree → press Back → nothing happens / escapes AKT) and the
end-to-end proof on deployed staging (`https://v2.mrtechnobaba.co.in`), desktop Chrome + Android Chrome.

> **OWNER VERIFICATION (2026-12-24).** The owner personally verified the fix on desktop and mobile:
> **desktop browser Back — PASSED; mobile browser/system Back — PASSED; UPI launch and return — PASSED.**
> This clears the one scenario I could not test myself (E / UPI-return, previously BLOCKED by the financial
> boundary). All Stage 2 acceptance criteria now pass. **Stage 2 is complete and owner-accepted.**

---

## 1. The original problem, reproduced BEFORE the fix

Confirmed at runtime against the **real Cashfree sandbox modal** (desktop Chrome, authenticated):
pressing the browser/system **Back** while the Cashfree `_modal` was open **fired no parent `popstate`**
(the cross-origin `sdk.cashfree.com` iframe swallowed it), the `#cashfree-modal-container` **stayed on
screen**, and the customer was not returned to a usable checkout — repeated Back then walked the shallow
tab history out of AKT (the owner's recording: Back → Google new tab). Root cause and the lifecycle trace
are in `CASHFREE_BACKNAV_STAGE1_ROOTCAUSE_2026-12-24.md`.

Two structural facts (both verified live) made the old guard insufficient:
1. The Cashfree `_modal` is a **cross-origin iframe**; its own navigation inserts joint history entries
   **above** any sentinel armed before it opened, so Back navigates the iframe (iframe-only popstate), not
   our top-level guard.
2. The v3 SDK exposes **no programmatic close / no `onClose`** for a hosted `_modal`. The only close signal
   is the SDK removing `#cashfree-modal-container`; and the old `returnToCheckout` never removed it, so even
   when React advanced, the Cashfree sheet lingered on screen.

## 2. The fix (frontend only — smallest reliable solution)

Files: `lib/checkout-nav.ts`, `app/checkout/page.tsx`, `lib/cashfree-web.ts` (one export). No SDK version
change, no Phase-2 redirect, no backend/DB/New-App change, no B1/B2/B3 change.

- **Arm a sentinel ABOVE the modal, and keep it on top** (`installReturnToCheckoutGuard`): a
  `MutationObserver` re-arms a history sentinel whenever `#cashfree-modal-container` appears, plus on each
  full iframe `load`, so the customer's first Back pops OUR entry and reaches the guard instead of being
  swallowed by the iframe.
- **Re-arm on every Back**: repeated/rapid Back can never walk the history out of AKT while the payment is
  held (net history change per Back is zero).
- **Actually close the Cashfree sheet on Back/return** (`closeCashfreeModal`, called from
  `returnToCheckout` and the Back handler): removes `#cashfree-modal-container`. Verified live this leaves
  only the SDK's hidden **0×0 `display:none`** comms iframe — the SAME end state as Cashfree's own ✕ — so no
  visible or interactive iframe is left behind (the owner's explicit concern).
- The Back path **aborts the in-flight launch/poll** (`returnToCheckout`) so the order stays
  ACTIVE/resumable; the verdict stays backend-authoritative (`/api/payment/status`). The payment is never
  marked failed and never falsely marked paid. UPI-return (`markPaymentInFlight`) is preserved; the modal is
  removed only on explicit Back, never on focus/visibility.

## 3. Checks

- Unit/integration: `vitest` — `lib/__tests__/checkout-nav.dom.test.tsx` 8/8 pass (added coverage for
  `closeCashfreeModal` and the arm-above-modal behaviour). Full suite 866/871 pass; the **1 failure is a
  pre-existing, unrelated** `chrome.test.ts` bottom-nav test (my diff touches only checkout-nav/cashfree-web/
  page.tsx), 4 skipped.
- Types: `tsc --noEmit` clean.
- Production build: `next build` succeeds (`/checkout` compiles).
- Deploy: built image `wt-stage2-backnav`, recreated **only** `aktv2-web` via
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps --force-recreate web`
  (no `--remove-orphans`; `aktv2-meili` + `akt-ai-gateway` untouched). Local `127.0.0.1:3000` = 200, public
  `/checkout` = 200.

## 4. E2E results (deployed staging, real Cashfree sandbox, authenticated)

### Desktop Chrome (1200px, account 9693127455, cart ₹10,536)
| # | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| A | Place order → modal opens over checkout | Modal over checkout, data intact | Modal opened; +5 history entries; top `history.state.aktPayOverlay=true` (sentinel on top) | **PASS** |
| B | Browser Back while modal open | Modal closes, return to SAME checkout, data intact | Parent `popstate` FIRED; `#cashfree-modal-container` removed (only hidden 0×0 iframe left); URL `/checkout`; all selections intact; resumable | **PASS** |
| C | Repeated browser Back | Never escapes AKT | checkout → checkout → home, all `origin=v2.mrtechnobaba.co.in`, `insideAKT=true`, cart preserved | **PASS** |
| — | Cashfree's own ✕ | Clean close, backend-authoritative | ✕ → Cashfree's own "Leaving Checkout?" → "Yes, Leave" → AKT "Checking payment" (backend poll) → "Order closed" (terminal). No stuck modal, no escape. | **PASS** (see B1 note) |
| F | No false success | Never show paid without payment | Never saw a paid screen; Back path leaves order resumable | **PASS** |
| G | Data preservation | Address/billing/delivery/coupon kept | All intact on every return | **PASS** |

### Android Chrome (emulator akt_a16, same account/cart)
| # | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| A | Place order → modal opens | Modal over checkout | Cashfree mobile modal opened (₹10,536) | **PASS** |
| B | **Android system Back** (keyevent 4) | Modal closes, return to SAME checkout | Modal gone, back on Checkout, **still in Chrome** (`mCurrentFocus=com.android.chrome`), data intact; banner "Previous payment is pending … items, wallet and total are kept; you can still update…", button "Continue payment" (resumable) | **PASS** |
| C | Repeated system Back | No escape while payment pending | 2nd system Back stayed on the resumable checkout (guard keeps trapping while outstanding) — never left AKT | **PASS** |
| D | App "< Checkout" back arrow (after modal closed) | Navigates within AKT | Navigated to Account (within AKT); a couple of extra history entries from the no-escape sentinels, never leaves AKT | **PASS** (minor note) |
| F | Not failed / not false paid | Backend-authoritative | Order stayed ACTIVE/resumable ("Continue payment"), no false paid | **PASS** |
| G | Data preservation | Selections kept | Address (Raul/Delhi), Borzo ₹99, total ₹10,536 all intact | **PASS** |

## 5. BLOCKED / NOT TESTED (never passed by inference)

- **E — UPI external-app return**: was BLOCKED for me (financial boundary + emulator has no UPI app).
  **RESOLVED by owner testing (2026-12-24): UPI launch and return PASSED.** The code preserves UPI-return
  (`markPaymentInFlight`, no modal removal on focus/visibility); the owner confirmed the full journey works.
- **Successful payment / PaidScreen / GA4 `purchase`**: BLOCKED (no real payment made). Not required for the
  Back/close fix, but flagged as not covered.
- A true gateway **"failed"** result screen was not forced; the backend-authoritative **terminal** path was
  exercised via Cashfree's own ✕ ("Order closed").

## 6. Out of scope (confirmed untouched)

B1 (RECONCILE terminating a still-payable order on Cashfree's own close — the "Order closed" seen on the
desktop ✕ path), B2 (resume re-keys via `placeOrder`), B3 (`apiCall` logout on transient profile error) are
**Stage 3**. The session-expired note seen on the emulator login is B3, pre-existing. None was changed.

Notably, the new Back path (our guard) **aborts before reconcile**, so system/browser Back leaves the order
resumable rather than triggering B1 — an incidental improvement, not a B1 fix.

## 7. Handover gate

| # | Criterion | Status |
|---|---|---|
| 1 | Original problem reproduced before fix | ✅ (§1) |
| 2 | Fix implemented | ✅ (§2) |
| 3 | Tested on real Cashfree sandbox | ✅ |
| 4 | Desktop Chrome passed | ✅ |
| 5 | Android Chrome passed | ✅ |
| 6 | All three Back controls tested separately | ✅ browser Back, Android system Back, Cashfree ✕ (app back arrow after close also checked) |
| 7 | UPI external-app return tested | ✅ owner-verified (2026-12-24) |
| 8 | Checkout data preservation verified | ✅ |
| 9 | No unresolved P0/P1 introduced in Stage 2 | ✅ (B1/B2/B3 pre-existing, Stage 3) |
| 10 | Evidence for every pass | ✅ (screenshots + history/popstate probe) |

**All ten criteria met** — the nine I verified on the real sandbox (desktop + Android), plus UPI-return
(E / #7) now owner-verified (2026-12-24). **Stage 2 complete and owner-accepted.** Not deployed to
production.
