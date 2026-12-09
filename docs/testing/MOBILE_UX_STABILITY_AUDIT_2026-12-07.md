# AKT V2 — Mobile UX Stability Audit (F1–F5 + C1–C3)

**Date:** 2026-12-07 · **Mode:** investigation only — no code changed, nothing merged/deployed, staging untouched.
**Reference behaviour:** New App `src/app/shell/chrome.ts` @ `release/akt-v53-five-workstreams` (4f408f7).

---

## 0. Environment (established, §3)

| Item | Finding |
|---|---|
| Host in both videos | Address bar reads `2.mrtechnobaba.co.in`, but that host is **unreachable** (HTTP **000**, no vhost). DNS for `2.` and `v2.` both → `82.112.236.237`. The real host is **`v2.mrtechnobaba.co.in`**; the leading "v" is hidden behind Chrome's site-info icon. **There is no separate "2." build.** |
| Deployed build under test | **`sha-d7a5cc1`** = integration preview = `main` + PR #41 + PR #42 + PR #43. Container `aktv2-web` started **16:17 UTC (21:47 IST)**. |
| Staging `main` | `4258aed` (= PR #39; pre-chrome — search + cart on every route). |
| Video 1 (`…21.53.12.mp4`, 73 s, recorded ~21:51 IST) | **Partly stale.** Early frames show the *correct* new chrome (cart with no search, F1 bar); after the Cashfree round-trip it reverts to **old** chrome (search + cart on `/cart`). A tab opened before the 21:47 deploy, restored from bfcache/HTTP cache. Not representative of the current build. |
| Video 2 (`…22.09.41.mp4`, 100 s, recorded 22:07–22:08 IST) | **Current build** (`sha-d7a5cc1`, deploy was 21:47). This is the authoritative evidence below. |

Every finding below was reproduced against `sha-d7a5cc1` — live in the in-app browser at 375 px and/or in Video 2 (real Android device) — plus source inspection for root cause.

---

## 1. Consolidated defect register

| ID | Finding | Evidence / reproduction | Root cause | Candidate PR | Status | Recommended action |
|---|---|---|---|---|---|---|
| **F1** | Cart sticky "Checkout" CTA vs bottom nav | Video 2 (real device) + live /cart: CTA sits **above** the 56 px bottom nav; both visible & tappable. | `app/cart/page.tsx` passes `navOffset` → `StickyBar` uses `bottom-[calc(3.5rem+env(safe-area-inset-bottom))]`. | **#41** | **Fixed with evidence** (incl. real device) | Keep #41. |
| **F2** | Android keyboard hiding sheet CTA | Video 2: sign-in + OTP sheets open with the keyboard up; "Send OTP" / "Verify & continue" remain visible and usable. | `app/layout.tsx` sets `viewport.interactiveWidget='resizes-content'` (#42); `Sheet` has `max-h-[92dvh] overflow-y-auto` fallback. | **#42** | **Fixed with evidence (Android)**; **iOS Safari — Pending real-device validation** | Keep #42. Validate iOS Safari (interactive-widget unsupported < 17.4; relies on the `dvh`+scroll fallback). |
| **F3** | Header/search/cart clutter; duplicated cart affordance | Live at 375 px, current build: Home = compact header + in-content pill (no header search row); /search = live input; browse (/categories, /product-category/*, /brands, /collections) = pill + header cart; PDP = search icon + cart; /cart & focused flows = none; account dashboard = none + bottom nav. Matches New App. The "search on /cart" seen in **Video 1** was the **stale** page, not the current build (Video 2 /cart has no search). | `lib/chrome.ts` central route table + `MobileTopBar`/`MobileSearchSlot`/`BottomNav`; `SearchSheet` overlay. | **#43** | **Fixed with evidence** | Keep #43. (Route matrix in `docs/testing/G3.2_PR43_REFINEMENT_SEARCH_PARITY_2026-12-07.md`.) |
| **F4** | Category content obscured on return / scroll instability | **Reproduced live:** scroll `/categories` → open a category → Back → scroll position restores but the top tile row is **clipped under the sticky ~117 px header+search**. | Sticky header (MobileTopBar ~56 px + search pill ~60 px) overlays restored content; **no `scroll-padding-top`** on the scroll root. Compounded by **hard-coded sticky offsets** in `CatalogView`: `FilterBar` `top-[124px]`, rail `aside` `top-[176px]` — tuned to the *old* header height, not derived from it. | none | **Reproduced** (open) | Add `scroll-padding-top` = header height; replace hard-coded `top-[124px]/[176px]` with a CSS var for header height; verify on Back/Forward + scroll-restore. |
| **F5** | Checkout footer behind fixed "Place Order" | Video 2 + source: the global marketing footer renders on checkout; the fixed Place-Order bar (`bottom-0`) overlaps its last rows. | `app/layout.tsx` renders `<Footer/>` on **every** route (incl. focused flows). Checkout content has `pb-28`, but the **Footer sits outside that padding** → its bottom rows go under the fixed `StickyBar`. | none | **Confirmed** (open) | Suppress `Footer` on focused flows (checkout / account tasks / login) — matches the New App, which has no checkout footer — **or** add bottom padding (StickyBar height + safe-area) to the footer on mobile. |
| **C1** | Cart quantity/total desync (P1) | **Reproduced at 3 fps** (Video 2, t≈34 s): qty 3→4, line price jumps to ₹916 immediately, but **"Item total" & "To pay" stay ₹687 for ~0.3 s**, then converge to ₹916. | `lib/cart.tsx` `setQty` does an **optimistic** local `items` bump (line = price×qty, instant), while BILL/To-pay read **`summary.totals.grand_paise`** (server), updated only when the mutation response reconciles. Mismatch during the round-trip. | none | **Confirmed** — transient **display** inconsistency | **Not a charging defect:** checkout reads the server `summary` (authoritative; `subtotal = summary.totals.grand_paise/100`), and totals always converge to it. Fix the optics: during a pending qty mutation show the bill/To-pay in a muted "updating…" state, or optimistically recompute the bill subtotal from `items` until the server reconciles. (No reindex/flags/backend change.) |
| **C2** | Listing layout: left rail squeezes grid; names truncated | **Reproduced live at 375 px** + Video 2 (t 8–27 s, 91–98 s): `grid-cols-[84px_1fr]` = 84 px left image-rail + 2-col grid in ~280 px → names wrap/truncate ("JTX XD-7 LIMIT DISASSEMBLY…"), savings label collapses to "Save…", Add button cramped. | `CatalogView` `grid grid-cols-[84px_1fr]` with `SubcategoryRail` as a permanent left column at all widths; `ProductGrid` renders 2 columns in the remaining width. Deliberate ("app's left rail") but too tight for 320–390 px. | none | **Confirmed** (design/UX, open) | Redesign the mobile subcategory selector: horizontal scroll-chips above the grid, or a "Categories" button → bottom-sheet (reuse `FilterSheet`/`Sheet`), freeing full width for readable cards. Keep the left rail for ≥ lg. Preserve canonical `scat_id` links + merchandiser order. |
| **C3** | Checkout content accessibility (scroll / keyboard / states) | Video 2 + source: normal scroll OK; keyboard states OK (F2); **bottom overlap = F5**; address-select / payment-select / validation states not exercised live (auth-gated). | See F5 for the overlap; other states depend on the shared `Sheet` (F2 fix). | partially via #42/#41 | **Partially fixed** | Fix F5; then real-device pass over address selection, payment selection, validation and loading states with the keyboard open. |

**Confirmed defects (current build):** F4, F5, C1, C2.
**Fixed with evidence:** F1, F2 (Android), F3.
**Hypotheses needing more evidence:** none outstanding — all eight reproduced or explained. iOS Safari (F2) and the auth-gated checkout states (C3) are the real-device gaps.

---

## 2. Root-cause summary

Three independent classes, not one regression:

1. **Header-height coupling (F4).** The chrome work (#43) shrank the mobile header, but listing sticky offsets (`top-[124px]`, `top-[176px]`) and the absence of `scroll-padding-top` were never re-derived from the new height, so scroll-restore and sticky stacking clip content under the header.
2. **Global footer on focused flows (F5).** `Footer` is unconditional in the layout; on checkout it both looks wrong (no New-App analogue) and collides with the fixed CTA.
3. **Optimistic-line vs server-summary skew (C1).** Two totals sources (instant client line, delayed server bill) are visible simultaneously for a few hundred ms. Correctness is intact (server wins); the optics are the defect.
4. **Density (C2).** A desktop-style permanent left rail is kept at phone widths, starving the product grid.

None of these touch Cashfree, payment verification/recovery, wallet/coupon lifecycle, or New-App API contracts.

---

## 3. Prioritised correction sequence (for a *future, separately-approved* change)

1. **C2** — mobile listing readability (highest customer impact; every browse session).
2. **F4** — header-height-aware sticky/scroll (affects all listing + categories navigation).
3. **F5** — footer on focused flows + CTA overlap (checkout trust).
4. **C1** — pending-state on cart totals (perceived correctness).
5. **F2 iOS** + **C3** — real-device validation passes.

---

## 4. Existing PRs — retain vs revise

| PR | Scope | Verdict |
|---|---|---|
| **#40** | `docs/testing/MOBILE_QA_CHECKLIST.md` | **Retain** (docs only). |
| **#41** | Cart CTA `navOffset` + `app/cart/page.tsx` | **Retain** — F1 fixed, real-device confirmed. No regression. |
| **#42** | `viewport.interactiveWidget` | **Retain** — F2 fixed on Android. Add an iOS-Safari validation note before merge. |
| **#43** | Central mobile chrome | **Retain the chrome**, but it **introduced F4** (shrunk header without updating `CatalogView`'s hard-coded sticky offsets / adding `scroll-padding-top`). F4's fix belongs with or immediately after #43. Does **not** address C2 (pre-existing listing layout) or F5 (pre-existing global footer). |

No PR should be merged as part of this investigation.

---

## 5. Regression test requirements (for the fixes)

- **Unit:** extend `lib/__tests__/chrome.test.ts` invariants; a cart-totals test asserting bill/To-pay never exceeds the server summary and converges; a listing-layout snapshot of the mobile grid column count.
- **Live (built-in browser) at 320 / 360 / 375 / 390 / 414 / 430 px:** listing card width + no truncation of price/stock/Add; `scroll-padding-top` on Back/Forward; checkout footer reachable and not under the CTA; cart qty rapid-tap totals.
- **Real device (Android + iOS):** F2 keyboard on OTP/address/search; C3 checkout states; C1 rapid qty; F4 scroll-restore.
- **CLS:** measure on Home, listing, PDP, cart, checkout; attribute shifts (image/font/API/header-resize/sticky).

## 6. Real-device validation still required

- **iOS Safari** — F2 keyboard (interactive-widget unsupported < 17.4; the `dvh`+scroll fallback must hold), F4 scroll-restore, safe-area insets.
- **Android (post-fix)** — C2 new mobile selector, F4, F5, C1 pending-state.
- **Auth-gated checkout (C3)** — address selection, payment selection, validation + loading states with keyboard open (staging test login `9693127455` / OTP `123456`, no SMS).

---

## 7. Acceptance note

Per §9 of the brief, readiness is a *stable, polished* mobile journey — not a green build. Against that bar: F1/F2(Android)/F3 meet it; **C2, F4, F5 do not yet**, and **C1** needs the pending-state polish. These are display/layout fixes with no payment/commerce-logic risk.
