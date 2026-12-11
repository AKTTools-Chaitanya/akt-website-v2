# AKT Website V2 — Real-Device Mobile QA Checklist

Executable mobile validation standard, created after the F1/F2 escape postmortem. It exists because an
automated "no horizontal overflow" sweep passed while two P1 defects shipped: **F1** the cart's sticky
checkout CTA was hidden behind the mobile bottom tab-bar, and **F2** the login sheet's *Send OTP* button
was hidden behind the Android keyboard. Neither is an overflow bug; both live in fixed/sticky stacking
and keyboard/viewport behaviour — classes the old process never exercised.

## Rules (non-negotiable)
1. **Emulation is not a PASS for interaction classes.** A browser viewport resize may screen for layout,
   but **fixed/sticky overlap, the on-screen keyboard, and safe-area MUST be validated on a real device.**
2. **"No horizontal overflow" is not evidence of a clean mobile screen.** It never catches a z-index/fixed
   overlap (F1) or a keyboard overlay (F2).
3. **Every PASS needs the named evidence** (screenshot/recording/DOM dump) attached — not "looks fine".
4. **Test the loaded state**, not the empty one: cart **with items**, checkout **signed-in**, forms **with
   the keyboard open**.
5. Record device make + OS version + browser version for every real-device run. Label any emulated result
   **EMULATED** explicitly.

## Devices & browsers
| | Required | Evidence |
|---|---|---|
| Android Chrome (real phone) | **Mandatory** for sign-off | Device/OS/Chrome version string + screenshots/recording |
| iOS Safari (real iPhone) | Mandatory **if a device is available**; otherwise mark **UNVERIFIED-iOS** | Device/iOS/Safari version + screenshots |
| Touch-enabled emulation (Chrome DevTools device mode, `pointer:coarse`) | Pre-screen only | Labelled EMULATED |

## Viewport widths
Run each journey at **320, 360, 375, 390, 414, 430** px. Portrait mandatory; landscape for cart, checkout,
login, PDP gallery. PASS = no clipping/overlap/overflow and all tap targets ≥ 40px at every width.

---

## A. Fixed / sticky element interaction (the F1 class)
For every route that has a sticky/fixed bottom element, enumerate **all** `position:fixed`/`sticky` elements
and prove they do not overlap.

| ID | Route | Scenario | Expected | Evidence |
|---|---|---|---|---|
| A1 | `/cart` (≥1 item) | Bottom tab-bar + sticky "To pay / Checkout" bar both present | Checkout bar sits **fully above** the tab-bar; its label + button are 100% visible and tappable | Screenshot at 360 & 430; DOM: `checkoutBar.bottom ≤ nav.top` |
| A2 | `/checkout` (signed-in, ≥1 item) | Sticky "Place order" bar | Fully visible; tab-bar correctly **hidden** on checkout | Signed-in screenshot; DOM dump of fixed elements |
| A3 | `/product/details/[slug]` | Any sticky add-to-cart | Does not overlap the tab-bar | Screenshot |
| A4 | All routes | Scroll to the very bottom | Last content row is **not** hidden under the tab-bar | End-of-scroll screenshot |
| A5 | Any route, tab-bar | Tap each of Home/Explore/Categories/Cart/Account | Correct nav + active state; nothing underneath is accidentally tapped | Short recording |

## B. Keyboard & forms in modals/sheets (the F2 class)
Open the **real** on-screen keyboard on **every** input inside a modal/bottom sheet and confirm the submit
button stays visible and tappable **without** dismissing the keyboard.

| ID | Surface | Scenario | Expected | Evidence |
|---|---|---|---|---|
| B1 | Login sheet | Focus phone field → keyboard opens | "Send OTP" fully visible **above** the keyboard, tappable | Android screenshot with keyboard up; repeat iOS |
| B2 | Login sheet | OTP step (6 cells) + keyboard | All 6 cells + "Verify" visible above keyboard; paste works | Screenshot |
| B3 | Login sheet | Email step + keyboard | Email field + "Finish sign-in" visible above keyboard | Screenshot |
| B4 | Address form (checkout / account) | Focus each field; keyboard up | Active field + save button visible; field scrolls into view | Screenshot per field group |
| B5 | Coupon entry (cart/checkout) | Focus coupon input | Input + apply button visible above keyboard | Screenshot |
| B6 | Support → new request | Focus message / attachment | Field + submit visible; attachment control reachable | Screenshot |
| B7 | All of the above | Close keyboard (done/back) | Sheet returns to rest; no residual gap or stuck scroll | Screenshot |

## C. Safe-area (notch / gesture bar)
| ID | Scenario | Expected | Evidence |
|---|---|---|---|
| C1 | Tab-bar on a gesture-navigation device | Bar content sits above the OS gesture bar (`env(safe-area-inset-bottom)` applied) | Screenshot on a gesture-nav device |
| C2 | Sticky checkout bar + safe area | Button not under the gesture bar | Screenshot |
| C3 | Login sheet bottom | Sheet padding clears the gesture bar | Screenshot |
| C4 | Notched iPhone, landscape | No content under the notch/home indicator | iOS screenshot |

## D. Complete customer journeys (guest AND authenticated)
Run each end to end on a real device; capture a recording.

| ID | Journey | Must cover | Evidence |
|---|---|---|---|
| D1 (guest) | Home → search → category → PDP → add to cart → cart → proceed → **login (OTP)** | Tab-bar + sticky bar together; keyboard on OTP | Recording |
| D2 (auth) | Signed-in → cart (items) → checkout → address → payment screen (do **not** pay) | Place-order bar; address keyboard; no tab-bar on checkout | Recording (stop before payment) |
| D3 | Account → orders → order detail → invoice; wallet; wishlist | Loaded (not empty) states | Screenshots |
| D4 | Support → new request → attach → submit draft (do not send real) | Keyboard + attachment | Screenshots |
| D5 | Account deletion up to the OTP step (do **not** delete) | OTP keyboard; typed-DELETE field | Screenshots |

## E. Drawers / sheets / dialogs behaviour
| ID | Scenario | Expected | Evidence |
|---|---|---|---|
| E1 | Cart drawer open | Focus trapped; background inert; body scroll locked | Recording |
| E2 | Any sheet | Esc / backdrop / close button all dismiss; focus returns to trigger | Recording |
| E3 | Category drill-down / Explore menu (touch) | Opens, scrolls, closes; no overlap with tab-bar | Recording |
| E4 | Sheet internal scroll | Long sheet (filters) scrolls internally; page behind does not | Screenshot |

## F. Accessibility / focus (mobile)
| ID | Scenario | Expected | Evidence |
|---|---|---|---|
| F1a | Each dialog | `role="dialog"`, `aria-modal`, labelled, focus trap, focus restore | DOM inspection |
| F2a | Reduced motion | Animations respect `prefers-reduced-motion` | Setting + screenshot |
| F3a | Contrast | Text/controls meet WCAG AA at mobile sizes | Scan result |
| F4a | Form errors | Announced (`role="alert"`) and visible above the keyboard | Screenshot |

## G. Scrolling / content obscured
| ID | Scenario | Expected | Evidence |
|---|---|---|---|
| G1 | Every route, scroll to end | Nothing permanently hidden under any fixed bar | End screenshot |
| G2 | Orientation change mid-scroll | Layout reflows; no clipped/overlapping controls | Before/after screenshots |
| G3 | Pull-to-refresh / browser chrome collapse | Fixed bars reposition correctly | Recording |

---

## Sign-off gate
A route/journey is **PASS** only when: tested at all six widths on **real Android Chrome** (and iOS Safari
or explicitly marked UNVERIFIED-iOS), with the keyboard exercised on every in-sheet input, fixed/sticky
elements proven non-overlapping, safe-area verified, and the named evidence attached. Anything short of that
is **NOT PASS** — record it as PARTIAL (emulated) or UNVERIFIED, never as a silent PASS.
