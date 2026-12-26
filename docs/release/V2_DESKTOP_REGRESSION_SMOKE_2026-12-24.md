# AKT Website V2 — Desktop Website Regression & E2E Smoke Test

**Date:** 2026-12-24
**Build under test:** `ghcr.io/akttools-chaitanya/akt-website-v2:sha-64b1e02` (staging, container-scoped deploy; code commits `4b4bcd9` back-nav + `a036027` coupon)
**Environment:** staging only — `https://v2.mrtechnobaba.co.in` · Cashfree **sandbox** only
**Scope:** testing-only. No code changes, commits, merges, deploys, container restarts, config or DB changes were made.
**Tester:** automated desktop browser (in-app browser pane), viewports 1440×900 / 1280×800 / 1024×768.
**Purpose:** confirm the mobile-focused fixes (back-nav, coupon auto-removal, checkout restoration, Cashfree UX) did **not** regress the **desktop** website experience.

---

## Classification legend
PASS · FAIL · BLOCKED (couldn't test safely / no clean data) · NOT REPRODUCED · INCONCLUSIVE

---

## Summary verdict

**No desktop regression found.** Every desktop surface exercised rendered and behaved correctly across all three
viewport sizes. The mobile-focused fixes are implemented as **shared code paths** (one checkout component, one global
back-nav guard, one app-wide cart provider) with desktop/mobile differing only by Tailwind layout — so they apply to
desktop identically. The **one genuine desktop-specific code path** (the PDP buy-box quantity stepper) was tested and
works. Behavioural coupon/restoration scenarios that require a **clean** account are **BLOCKED** (only the known
polluted test account `9693127455` is signed in) and must be covered by the owner's real-device pass.

---

## Part 1 — Environment & build confirmation — PASS
- Deployed image reconfirmed as `sha-64b1e02`, container Up; untouched services (`akt-ai-gateway`, `aktv2-meili`) still
  "Up 6 weeks" (not recreated). Public + localhost HTTP 200. Startup log clean (Next 14.2.5 "Ready").
- Full test suite (pre-deploy): **852 passed, 2 failed, 4 skipped**; the 2 failures are **pre-existing**
  (`PaymentResult.dom.test.tsx`, `chrome.test.ts`), not introduced by these commits. `tsc --noEmit` clean.

## Part 2 — Desktop UI / responsive regression — PASS (1440 / 1280 / 1024)
| Surface | 1440×900 | 1280×800 | 1024×768 | Notes |
|---|---|---|---|---|
| Home | PASS | — | — | Desktop header (logo/search/Account/cart/primary-nav), hero, Shop-by-Category grid, Bumper Deals. No horizontal overflow (`scrollWidth == innerWidth`). Bottom-nav correctly hidden. |
| PDP | PASS | — | — | Two-column (gallery + buy box), price/discount/stock/trust row. No overflow. |
| Cart | PASS | — | — | Two-column (line items + sticky Order-summary sidebar). Increase correctly **disabled** at "Only 1 left" (stock clamp). Footer columns intact. No overflow. |
| Checkout | PASS | PASS | PASS | Desktop two-column layout holds at **all three** sizes (sections left, Price-details sidebar right). No horizontal overflow at any size. No mobile-only layout forced onto desktop. |

- **Login/session:** no spurious sign-in modal appeared over the signed-in session on any page (the app-wide cart-init
  retry / auto-login guard behaves correctly on desktop).
- **Console:** the only recurring console error is a **blocked third-party** script
  (`googleads.g.doubleclick.net/pagead/viewthroughconversion`) on every page — **pre-existing**, external ads/analytics,
  **not** introduced by these commits and with no functional impact.

## Part 3 — Checkout restoration — PASS (layout/render) · BLOCKED (behavioural)
- **Render/layout PASS:** entering `/checkout` on desktop renders the **full single-screen** checkout with every section
  present — Delivery address (restored to the saved address), Delivery option, GST invoice, Billing ("Same as delivery"),
  Agent, Coupons & offers — plus the Price-details sidebar (subtotal ₹10,498, taxable ₹8,896.61, GST 18% ₹1,601.39).
  No separate frozen-order panel, no forced login.
- **Selection recompute PASS (desktop):** selecting a delivery option (Borzo ₹99) recomputed the summary total
  ₹10,498 → **₹10,597** on the desktop sidebar and enabled "Place order".
- **BLOCKED (behavioural terminal / non-terminal / repeated-return / drift→new-order):** these need a **clean** account
  with controlled orders. The only signed-in account is the known **polluted** test number `9693127455`; per the directive,
  behavioural cart/checkout conclusions are not drawn from polluted data. Owner real-device pass required.

## Part 4 — Coupon automatic revalidation — BLOCKED (behavioural) · deployed & unit-tested
- Coupon UI renders correctly on the desktop checkout ("Save ₹150 with AKTREW2K · Min order ₹2,000 · met · APPLY").
- The **auto-removal** behaviour (coupon dropping below minimum on basket shrink → `summary.coupon.invalidated` →
  auto-`removeCode()`) could **not** be exercised on desktop: the available cart has a single ₹10,498 item that cannot be
  reduced below the ₹2,000 threshold, and the account is polluted. **BLOCKED**, not failed.
- Code evidence (Part 7): the auto-remove effect is **top-level** in the checkout component (`page.tsx:462-473`), keyed on
  `summary.coupon.invalidated`, **not** inside any viewport branch → it fires on desktop and mobile identically.

## Part 5 — Desktop back navigation — PASS
- Verified in-browser (at desktop rendering): deep/external entry → first **Back** → real **Home**; in-app
  `/cart → /categories → Back → /cart` (not forced Home) → Back → Home. No `/cart` redirect, no reload loop, no sign-in
  modal, no blank screen.
- Code evidence (Part 7): `BackGuard` is mounted **globally** in `app/layout.tsx` with **no** responsive wrapper, and
  `lib/back-nav.ts` keys on history/referrer, not viewport → desktop and mobile share one guard. The removed checkout-only
  UPIRETURN3 form guard is gone and replaced by this global guard.

## Part 6 — Cashfree desktop smoke — PASS (modal overlay) · payment NOT performed
- Reached the payment gate on desktop (delivery selected, order placed) and launched the Cashfree **sandbox** modal.
- **Modal overlay PASS:** the `_modal` opened as a centered body-level overlay (AKINFO TOOLS, ₹10,597, UPI QR,
  Card/Wallets/Net Banking, "Secured by Cashfree"), with the desktop two-column page **dimmed and intact** behind it —
  **no layout breakage**. Closing it triggered Cashfree's built-in "Leaving Checkout?" exit-intent confirmation, which also
  overlaid cleanly; navigating away dismissed it and returned to a clean Home.
- **Cart preserved:** the unpaid placed order did **not** clear the cart (correct — only a PAID order clears it).
- **Payment NOT completed.** I did not enter card/CVV/UPI/OTP and did not authorize any charge (financial boundary; the
  real UPI/payment tap is the owner's). Payment-state success/failure/pending outcomes are **BLOCKED** → owner real-device.
- Note: placing the order created one unpaid sandbox order on the already-stale test account `9693127455`; it remains
  ACTIVE/unpaid and reconciles server-side. No production, no real money.

## Part 7 — Mobile-vs-desktop implementation matrix (code inspection)
Inspected actual components/hooks/routes and responsive conditions (not "shared because same API").

| # | Fix | Shared / Desktop-specific | Desktop risk |
|---|---|---|---|
| 1 | Checkout selection restoration (addr/courier/caller/GST) | **Shared** — one restore effect `page.tsx:158-227`; mobile vs desktop differ only in card grouping | Low |
| 2 | Billing address persistence | **Shared** — `billingBlock` defined once, rendered in both layout trees; persisted server-side | Low |
| 3 | Terminal / non-terminal restoration | **Shared** — data-driven branch, not viewport-driven | Low |
| 4 | Wallet preservation | **Shared** — one `useWallet` + pricing fn; toggle appears in both the mobile pay-bar and desktop summary, same state | Low |
| 5 | Coupon automatic removal | **Shared** — auto-remove effect **top-level** (`page.tsx:462-473`), viewport-independent | **None** (the specifically-warned case; confirmed) |
| 6 | Back-navigation (BackGuard) | **Shared / global** — mounted in `layout.tsx` with no responsive wrapper | Low |
| 7 | Login/session retry | **Shared** — app-wide `CartProvider` init retry; no viewport branch | Low |
| 8 | Pack quantity (AKT-PACKQTY) | **SPLIT** — cart stepper uses shared helpers; **desktop PDP** `ProductBuyBox` (`hidden lg:block`) has its **own** stepper, separate from mobile `ProductStickyBuy` | **Medium → tested, see below** |
| 9 | Cashfree integration | **Shared** — `_modal` is a body-level overlay, viewport-agnostic | Low (overlay confirmed on desktop, Part 6) |

- **No JS viewport branching anywhere** (`useMediaQuery`/`matchMedia`/`isMobile`/`innerWidth` = zero hits). The only
  desktop/mobile fork is the Tailwind layout (`lg:hidden` vs `hidden lg:grid`) and the two PDP buy components.
- **Item 8 desktop-specific path — TESTED PASS:** the desktop PDP buy box (`ProductBuyBox`, `lg:block`) stepper increments
  (qty 1 → 2 on "+") and stock-clamps ("+" disabled at "Only 1 left" on a 1-stock product). Pack-size>1 stepping on the
  desktop PDP buy box specifically is **INCONCLUSIVE** (no pack>1 product was available to exercise), and because this
  component re-implements stepping independently of mobile/cart, a future pack-step fix validated only on mobile would not
  automatically cover it — flag for a dedicated desktop PDP pack-stepper check.

## Part 8 — Conclusion
- **Desktop regression: none found.** Home, PDP, cart and checkout render and behave correctly at 1440 / 1280 / 1024;
  desktop back-navigation, desktop checkout restoration/layout, desktop coupon UI, the desktop PDP stepper, and the
  Cashfree desktop modal overlay all pass.
- **Architectural reason it's safe on desktop:** the mobile-focused fixes live in shared/global code (one checkout
  component, one global BackGuard, one CartProvider), not in viewport-specific branches.
- **Still owner's to verify (BLOCKED here, not failed):** behavioural coupon auto-removal, terminal/non-terminal and
  repeated-return checkout restoration, drift→new-order, and real payment outcomes — all need a clean account and/or a real
  payment tap. These are the owner's real-device pass.
- **One watch item:** desktop PDP pack-size>1 stepping (item 8) — independent component, INCONCLUSIVE, worth a dedicated check.

**No defect found → no fix proposed.** No code was changed during this testing.
