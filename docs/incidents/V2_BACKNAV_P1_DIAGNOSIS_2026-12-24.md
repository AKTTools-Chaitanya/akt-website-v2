# P1 — V2 Back navigation: real-device diagnosis (no fix yet)

**Date:** 2026-12-24
**Evidence:** owner S23 recording `WhatsApp Video 2026-12-24 at 12.00.41.mp4` on deployed staging **`sha-9284a22`**.
**Status:** diagnosis only. **Nothing changed.** Awaiting owner review before any implementation.

> I over-claimed last time. A history-guard check in my own browser is **not** proof the customer journey
> works, and I said "fixed" without a real-device test. This document is evidence-based (file:line) and
> ends with a proposed correction modelled on the New App — for your review, not yet built.

---

## 1. What the video actually shows (sequence)

The site is opened from a **WhatsApp link into a Chrome Custom Tab** (the `X` + chevron toolbar, not full
Chrome tabs). Observed order:

1. Checkout (delivery = Karnataka *default*), wallet unchecked, "Select delivery option".
2. Delivery-option sheet (Borzo ₹99); items (3); total ₹2,184.
3. **A "Sign in or create an account" modal pops over the checkout** — with the keypad up — although the
   session is already signed in (address, wallet, "Continue payment ₹2,283" are all behind it).
4. "Previous payment is pending" resume screen (delivery now = Bihar — **different** from step 1).
5. Cashfree in-page sheet (UPI/QR, Net Banking, Card, Wallets), ₹2,283.
6. **Blank/grey page** with the Chrome omnibox focused on `https://v2.mrtechnobaba.co.in/` — the user is
   stranded and re-typing the URL by hand.
7. Back to Cashfree, then blank again.
8. Ends on a **fresh** checkout (`Place order`, not Continue) with yet another total **₹3,532** and a
   different address mix.

So: the sign-in modal fires mid-journey, blank screens strand the user, the order/address/total drift, and
Back is unpredictable — and in a Custom Tab the final Back exits to WhatsApp.

## 2. Deployment is NOT the problem (ruled out per §3)

- Running container: `aktv2-web → ghcr.io/akttools-chaitanya/akt-website-v2:sha-9284a22` (verified on KVM8).
- The `AKT-UPIRETURN3` code **is** executing on the public site (the `{aktResumeGuard:true}` sentinel fires
  on `v2.mrtechnobaba.co.in`). The intended code path runs; the approach is wrong for this environment.

## 3. Root causes (with source evidence)

### A. The web has NO global back model (the core defect)
The New App defines one real stack rooted at Home and an exit guard:
- `nextGenApp/src/app/navigation/RootNavigator.tsx:196` — one `Stack.Navigator initialRouteName="Home"`;
  Cart, CheckoutAddress/Delivery/Review/Status are screens pushed onto it.
- `nextGenApp/src/app/navigation/exitGuard.ts:40` (`handleRootBack`) — Back pops the stack; **only Home
  may close the app**; a single non-Home route is `reset` to Home, never exited. Deep links are built as
  `[Home, target]` so even a deep entry has Home beneath it.

V2 has **none** of this. The only back code is a bare `router.back()` on the header button
(`website_v2/components/MobileTopBar.tsx:56`) plus my checkout-only sentinel. There is no Home-rooted
stack, no deep-link seeding, no exit guard. So when the site is opened from a WhatsApp/deep link, the
browser history is just `[landing page]` — **the first Back leaves to WhatsApp**, exactly as recorded. This
is why "Checkout→Cart→Home→exit" does not happen: the web never built that stack.

### B. The sign-in modal over a signed-in session = a fail-to-guest auth race
- `website_v2/app/checkout/page.tsx:260` auto-opens the login modal when
  `shouldAutoOpenLogin(ready, mode==='server', …)` — i.e. whenever `ready && mode !== 'server'`
  (`lib/checkout-gate.ts:23`).
- `mode` comes from `init()` (`lib/cart.tsx:161`): `GET /api/cart` → `setMode(r.loggedIn ? 'server' : 'guest')`,
  and on **any** failure the `else` branch does `setMode('guest')` then `setReady(true)` (`cart.tsx:166-170`).
- The BFF sets `logged_in = Boolean(session)` where `session = await validatedSession()`
  (`app/api/cart/route.ts:27`). `validatedSession()` returns null not only for an expired cookie but **on a
  transient fault, without clearing the cookie** (`lib/session.ts:67` comment: "fault keeps the session
  (returns null for THIS read)").

**Net:** one slow/hiccuping `api-get-profile` validation on a reload → `/api/cart` says not-logged-in →
cart flips to **guest** → the login modal auto-opens over a genuinely signed-in customer. Every reload is
another roll of this dice, and the payment journey reloads a lot.

### C. Blank/grey screens = full-page hard reloads
Three sources, each a full reload that shows nothing during load/hydration:
1. **My own change:** `AKT-UPIRETURN3` routes Back via `window.location.assign('/cart')`
   (`app/checkout/page.tsx`, the UPIRETURN3 effect) — a **hard** navigation, not a soft router push.
2. Cashfree's `_modal` launch (`lib/cashfree-web.ts:189`, `redirectTarget:'_modal'`, no `return_url`); UPI
   and card legs leave the page / open a child tab.
3. The Chrome Custom Tab activity is recreated on return from the UPI app, reloading the page from scratch.

### D. Address / total drift
On each remount the checkout re-resolves its selection (`resolveEntrySelection`, `lib/checkout-gate.ts:183`)
— falling back to the **default** address when the outstanding selection can't be matched — and the order
flips between resume ("Continue payment") and fresh ("Place order"), so the shown address and total change
(₹2,184 → ₹2,283 → ₹3,532) run to run.

### E. The environment defeats a JS history sentinel
Inside a **Chrome Custom Tab**, the page does not own the system Back once history is exhausted — Android/
WhatsApp close the tab. A `history.pushState` sentinel can intercept *one* Back; it cannot keep the user
in-app indefinitely, and it cannot survive the Custom-Tab activity recreation. A client-side sentinel is
structurally the wrong tool here.

### F. My `AKT-UPIRETURN3` change (9284a22) made it worse — honest assessment
It arms broadly (on the payment marker, even with no outstanding order) and routes **every** armed Back to
`/cart` via a **hard reload**. That multiplies the blank-screen reloads (C) and the auth-race modal (B), and
it contradicts the correct model — Checkout Back should go to **Cart**, not always a hard `/cart` reload.
This matches your "worse, not better."

## 4. Why the previous fix passed my test but failed on your phone
I verified only the in-page history-sentinel mechanics in a desktop browser pane. That environment has no
WhatsApp launcher, no real UPI app, no Custom-Tab recreation, and no flaky-network auth validation — so it
could not reproduce any of B–E. The unit/pane "pass" was never evidence of the customer journey. That was my
mistake.

## 5. Correct target behaviour (your statement + New App)
Regardless of how the site is opened: **Checkout → back → Cart → back → Home → back → exit**, and everywhere
else Back returns to exactly where you were. Only Home exits. No sign-in modal mid-journey, no blank screens,
no address/total/order drift, cart/wallet/coupon kept. This is precisely the New App's `exitGuard` model.

## 6. Proposed correction (for your approval — NOT yet implemented)
Not another history-sentinel tweak. Port the New App's model to the web, in order of impact:

- **Step 0 — stop the bleeding.** Revert the `AKT-UPIRETURN3` hard-`/cart` Back behaviour (9284a22, and the
  earlier 49aaff0 sentinel) that routes every Back to `/cart` and forces hard reloads.
- **Step 1 — kill the mid-journey sign-in modal (smallest, highest impact).** Never auto-open login on an
  *unknown/faulted* auth state — only on a **confirmed** signed-out cart. Give the cart a distinct "auth
  unknown (fault)" state so a transient `/api/cart` failure does not masquerade as guest, and suppress
  auto-login while a payment resume is in progress.
- **Step 2 — a real global back model (the New App's `exitGuard` on the web).** Seed `[Home, target]` on any
  external/deep/WhatsApp entry (when there is no in-app history beneath the landing page), so Back always has
  Home underneath; make the header back and Android Back pop to the canonical parent (Checkout→Cart→Home…);
  and make **only Home** exit. This is the web analogue of `handleRootBack` + `linking.ts`.
- **Step 3 — make the payment return a real route (bigger; needs your go-ahead).** Give Cashfree a
  `return_url` to a dedicated `/checkout/return` route instead of the in-page `_modal`, so the return is a
  defined navigation with a real history entry and Back is deterministic even after a Custom-Tab reload.
  **This touches payment-session creation (lifecycle)** — flagged because the standing rule is no
  payment-lifecycle change without approval.

## 7. How I will test it on a real device (no simulator substitution)
On the S23 in Android Chrome, both **WhatsApp-launched (Custom Tab)** and **direct Chrome** entry:
add to cart → checkout → Cashfree sandbox → UPI leg → return → check destination + checkout state; repeat
×3; test browser Back, Android system Back, and the in-page Back button separately; confirm no sign-in modal,
no blank screen, no drift, and Checkout→Cart→Home→exit. The real UPI tap is yours to perform (financial
boundary); I will stage each case and record results separately. No PASS is claimed until this passes on
your phone.

## 8. Files / functions responsible
`app/checkout/page.tsx` (UPIRETURN3 effect + the `shouldAutoOpenLogin` effect, ~260) · `lib/checkout-nav.ts`
(`shouldArmFormBackGuard`, `installReturnToCheckoutGuard`) · `lib/checkout-resume-marker.ts` ·
`lib/checkout-gate.ts` (`shouldAutoOpenLogin:23`, `resolveEntrySelection:183`) · `lib/cart.tsx`
(`init:161`, `mode`/`ready`) · `app/api/cart/route.ts:27` · `lib/session.ts:70` (`validatedSession`) ·
`lib/cashfree-web.ts:189` (`_modal`) · `components/MobileTopBar.tsx:56` (bare `router.back()`).
**Reference:** `nextGenApp/src/app/navigation/exitGuard.ts`, `RootNavigator.tsx:196`.

## 9. Constraints honoured
Staging only · Cashfree sandbox only · no production · no merge · no production deploy · no new features.
Nothing implemented in this pass.
