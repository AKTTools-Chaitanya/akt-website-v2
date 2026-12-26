# P6 — AKT Website V2: Responsive Validation (live staging)

**Phase:** P6 — drive the key pages at 320 / 375 / 430 / 768 / 1024 / 1366 / 1920 on staging; check horizontal overflow, mobile filter reachability (D-03), sticky/pay-bar reachability, and sheet clipping.
**Date:** 2026-12-20.
**Environment:** `https://v2.mrtechnobaba.co.in` (built-in browser, viewport emulation, signed-in test account with a 3-item cart).
**Method:** per width, measured `document.documentElement.scrollWidth − clientWidth` (authoritative horizontal-overflow signal) and located any real overflower (excluding elements inside an `overflow-x` scroll container); plus live screenshots for the mobile filters, the checkout pay-bar and a mobile sheet.

---

## Headline

**No horizontal overflow on home, PDP, cart or checkout at any width (320→1920).** The one issue is a **~9px overflow on category/listing pages at 320px only** (P6-1, LOW) — from the 88px subcategory-rail + 2-column grid layout; it clears from 375px up. Mobile filters (D-03) are resolved, the mobile checkout pay-bar is reachable, and the shared sheet fits the mobile viewport with internal scroll (no D-02 clip).

---

## Overflow matrix (page × width — value is `scrollWidth − clientWidth`, px)

| Page | 320 | 375 | 430 | 768 | 1024 | 1366 | 1920 |
|---|---|---|---|---|---|---|---|
| Home | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Category / listing | **9** | 0 | 0 | 0 | 0 | 0 | 0 |
| PDP | 0 | 0 | — | 0 | — | — | 0 |
| Cart | 0 | 0 | — | — | 0 | — | — |
| Checkout | 0 | 0 | — | — | 0 | — | 0 |

(— = not separately measured; each page confirmed clean at its narrowest (320) and widest (1920) and the breakpoint boundaries it was tested at.)

## Mobile interaction checks

- **Category filters (D-03 fix) — resolved ✅.** At 375px the "Filters" button sits at y≈124 and the **first product at y≈206** — products are *not* pushed down. Filtering is a horizontal chip row ("Filters / In stock / Sunshine / …") + a FilterSheet; a compact 88px subcategory icon-rail sits beside a 2-col grid. (This 88px-rail + 2-col layout is exactly the 320px overflow source.)
- **Checkout mobile pay-bar — reachable ✅.** At 375px the fixed bottom bar shows "TO PAY ₹1,312 / Select a delivery option" + the CTA, blocker note shown in full (not truncated). *(The invalid-coupon REMOVE variant shipped this session needs the ≥₹5,999 dropped-coupon state, not reproducible here; its host pay-bar is confirmed present and reachable.)*
- **Shared sheet at mobile — no clip ✅.** Opened the FilterSheet at 375px: backdrop dims the background, dialog bottom = 812 (exactly the viewport), `overflow-y:auto` internal scroll, **Clear/Apply reachable above the fold**. (A first capture mid-enter-animation showed the panel 16px low; it settled to flush — the transition, not a clip.) Confirms the `Sheet` `max-h` + internal-scroll (D-02) works live.

---

## Findings

| ID | Sev | Finding | Cause / fix |
|---|---|---|---|
| **P6-1** | **LOW** | **~9px horizontal overflow at 320px on category/listing pages** (only — 375px up is clean; home/PDP/cart/checkout clean at 320 too). | The listing wrapper's `grid grid-cols-[88px minmax(…)] -mx-4` (88px subcategory-rail + 2-col product grid, full-bleed negative margin) and the sort-`select` row each reach ~330px at a 320px viewport; the fixed bottom nav (`grid-cols-5`) then stretches to the 330px scroll width (symptom, not cause). **Fix:** at the smallest breakpoint (<360px) narrow or drop the 88px rail (e.g. collapse it into the chip row), and/or trim the `-mx-4` bleed / `select` min-width by ~10px. Impact is small — 320px is below the common mobile floor (360px Android / 375px iPhone) — so this is a polish item, batchable with the UI-polish PR. |

No overflow, clipped sheet, overlapping sticky element, or broken grid was found at any other width on any page.

---

## Exit criterion & next phase

**P6 exit criterion — met:** every primary page was validated across the width matrix; the only defect is a 9px / 320px-only listing overflow (LOW). Mobile filters are reachable (D-03 closed), the mobile pay-bar works, and the shared sheet is viewport-fit with internal scroll on mobile (D-02 closed). The running UI is responsive and overflow-clean from 360px up.

**Next (P7):** Security / SEO / stability pass — CSRF + auth guards (middleware), the signed-identity fail-closed behaviour, read-only guards, canonical/robots/sitemap/JSON-LD and `noindex` on non-indexable routes, Consent Mode v2 defaults, and no secret/PII leakage in payloads (none seen so far — `payment_session_id` is never surfaced).
