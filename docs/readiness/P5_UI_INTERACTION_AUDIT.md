# P5 — AKT Website V2: UI / Interaction & Accessibility Audit

**Phase:** P5 — modal/sheet consistency, focus management, keyboard operation, and the verification-screen UX (P3-4).
**Date:** 2026-12-20.
**Method:** code audit of the shared primitive + every modal consumer, plus a **live** keyboard/focus drive of a real sheet on staging (`v2.mrtechnobaba.co.in`, signed-in test account).

---

## Headline

**The modal system is in good shape and the G3.1 modal defects (D-02/D-04/D-05) are resolved.** The whole site routes dialogs through one correct, accessible primitive (`components/ui/Sheet.tsx`); every consumer gives its dialog an accessible name; and a live drive confirmed the full open → focus-in → scroll-lock → Esc → unmount → focus-restore cycle. The verification screens are outcome-honest. Findings are three LOW a11y enhancements and some file housekeeping — no blocking defect.

---

## 1. Shared `Sheet` primitive (`components/ui/Sheet.tsx`) — strong ✅

| Requirement | Implementation | Status |
|---|---|---|
| `role="dialog"` + `aria-modal="true"` | lines 283-284 | ✅ |
| Accessible name (`aria-labelledby` / `aria-label`) | 285-286, fallback | ✅ |
| Focus moves in on open (respects inner autoFocus, else first control, else panel) | 140-142 | ✅ |
| **Focus-trap** (Tab/Shift-Tab wrap first↔last; empty→panel) | 144-166, capture phase | ✅ |
| **Esc closes** (stopPropagation) | 145-149 | ✅ |
| Backdrop click closes | 258-264 | ✅ |
| **Focus-restore to trigger** with `preventScroll` (no scroll-jump) | 103,108,174-177 | ✅ |
| **Inert-when-closed** (D-04): component **unmounts** on close — nothing behind is tabbable/SR-reachable | 249 (`return null`) | ✅ |
| **Body scroll-lock, reference-counted** (overlapping sheets can't leave body stuck) | 126-130, `lib/scroll-lock` | ✅ |
| **max-height + internal scroll** (D-02: OTP step / keyboard never clips CTA) | 53,55-56 (`max-h`, `overflow-y-auto`) | ✅ |
| `env(safe-area-inset-bottom)` | 56 | ✅ |
| Portal to `<body>` (escapes transformed/blur ancestors e.g. sticky header) | 254 | ✅ |
| Keyboard-aware bottom-sheet positioning (jump-proof phone→OTP→email) | 197-247 | ✅ (sophisticated) |

This is the D-05 fix (real dialog) + D-04 (unmount) + D-02 (max-h/scroll) in one place. The reference-counted scroll-lock is a genuine correctness fix for the overlapping cart-drawer→login case (a per-instance lock would strand the body).

## 2. Consumers route through it, all with accessible names ✅

| Sheet | `Sheet` call | Accessible name |
|---|---|---|
| LoginModal | `anchor="top"` | `labelledBy="login-title"` |
| CouponSheet | default | `labelledBy="coupon-sheet-title"` |
| DeliverySheet | default | `labelledBy="delivery-sheet-title"` |
| AddressSheet | default | `labelledBy="address-sheet-title"` |
| FilterSheet | `variant="sheet"` | `labelledBy="filter-title"` |
| SearchSheet | `anchor="top" fullBleed` | `ariaLabel="Search products"` |

Two dialogs are intentionally self-rolled and both are correct:
- **CouponWin** — `role="alertdialog"` + `aria-modal` + `aria-labelledby="coupon-win-amount"` + Esc + focus-to-button; backdrop deliberately does **not** dismiss (must press "Got it"). A single-action celebration; appropriately not the full Sheet.
- **ConsentBanner** — `role="dialog"` + `aria-label="Cookie consent"`, deliberately **non-modal** (a cookie banner must not trap focus or block the page).

## 3. Live keyboard/focus drive (DeliverySheet on staging) ✅

Opened the delivery sheet and inspected the running DOM, then pressed Esc:
- On open: `role=dialog`, `aria-modal=true`, `aria-labelledby=delivery-sheet-title` → heading "Delivery option"; **focus moved inside the dialog**; body `overflow:hidden` (scroll locked).
- On **Esc**: dialog **unmounted** (all nodes gone), body `overflow:visible` (scroll restored), and **focus returned to the exact trigger** ("Change delivery option, currently Borzo Shipping Service").

A correct, complete modal a11y cycle, verified in the real browser — not just asserted in tests.

## 4. Verification-screen UX (P3-4) — honest; visual seal absent by design ✅/◐

`components/checkout/PaymentResult.tsx`:
- `ProcessingScreen` (ACTIVE) **never says "paid"**; heading "Payment processing" / "Finish your payment" (resumable); offers a re-check ("Check payment status"), **disabled while `rechecking`** ("Checking…"); focus/return also re-checks; does **not** start another payment while unresolved.
- `SessionMissingScreen`: *"Please don't place the order again… your order and its total are safe."*
- GA4 purchase fires only on backend-confirmed PAID (PurchaseTracker, deduped).
- The **bounded poll** itself (immediate + [3000,5000,8000], 15s cap) lives in `lib/payment-flow.ts` (P3 §1).

The money-authority + outcome-honesty invariants are all present. What's **absent by design** is the New App's visual *seal/countdown* machinery (the 16s countdown, action-seal) — the website uses an automated poll + a manual re-check button instead. This confirms **P3-4 as LOW** (legitimately different web UX), not a defect.

---

## Findings (all LOW / enhancement — none blocking)

| ID | Sev | Finding | Suggested enhancement |
|---|---|---|---|
| **P5-1** | LOW (a11y) | Background content is **not `inert`'d** while a modal is open — isolation relies on `aria-modal="true"` + the focus-trap + the fact that closed sheets unmount. Modern screen readers honour `aria-modal`, and Tab cannot leave the trap, so impact is small. | Add `inert` to the app root (or `aria-hidden` on the main landmark) while any Sheet is mounted, for belt-and-braces SR isolation on older AT. |
| **P5-2** | LOW (a11y) | `ProcessingScreen`/`SessionMissingScreen` change headings on the async status transition but have **no `aria-live` region**, so a screen-reader user isn't announced the processing→paid/failed change. | Wrap the status line in `aria-live="polite"` (or `role="status"`). |
| **P5-3** | INFO | **CouponWin** (single-button alertdialog) has no Tab-trap — Tab can leave to the page. Trivial given one action + Esc + no-backdrop-dismiss. | Optional: trap or route it through `Sheet` for uniformity. |
| **P5-4** | LOW (hygiene) | Finder-duplicate strays `components/SearchSheet 2.tsx`, `components/checkout/AddressSheet 2.tsx` (gitignored ` 2.` pattern) sit beside the real files. | Delete the ` 2.*` strays (already gitignored; not shipped). |

---

## Exit criterion & next phase

**P5 exit criterion — met:** the shared dialog system is consistent and accessible; all sheets have names; the open/trap/Esc/unmount/restore cycle is verified live; the verification UX is outcome-honest. The three a11y items are enhancements, not regressions, and can be batched into the UI-polish PR.

**Next (P6):** Responsive validation — drive the key pages (home, category, PDP, cart, checkout, the sheets) at **320 / 375 / 430 / 768 / 1024 / 1366 / 1920** on staging: no horizontal overflow, no clipped/again-jumping sheets, filters reachable on mobile (the G3.1 D-03 fix), sticky elements non-overlapping, grids intact, and the mobile pay-bar REMOVE (shipped this session) reachable.
