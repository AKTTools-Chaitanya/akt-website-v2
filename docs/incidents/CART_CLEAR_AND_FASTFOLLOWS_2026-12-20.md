# Website V2 — cart-clear bug + MOV progress + noindex + Ads CSP (2026-12-20)

Four focused items from the owner's mandate. Each has a root cause, a focused change, regression tests, and its own PR. **Nothing merged or deployed.** No backend/contract/scheduler/production change; the shared New-App APIs are reused throughout.

| # | Item | Severity | PR | Branch | Commit | Status |
|---|---|---|---|---|---|---|
| 1 | Cart not clearing after PAID | HIGH | [#52](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/52) | `fix/cart-clear-on-paid` | `a491b7d` | Fixed; E2E needs deploy+human pay |
| 2 | MOV/coupon progress indicator | MEDIUM | [#53](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/53) | `feat/cart-mov-progress` | `818d60f` | Fixed; live render needs deploy |
| 3 | Gated-route noindex | FAST-FOLLOW | [#54](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/54) | `fix/noindex-csp` | `3f23eaa` | Fixed + verified (rendered HTML) |
| 4 | Google Ads CSP | FAST-FOLLOW | [#54](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/54) | `fix/noindex-csp` | `3f23eaa` | Fixed + verified (CSP header) |

---

## P1 — Cart not clearing after a successful payment (HIGH)

### Evidence (owner's recording, inspected frame-by-frame)
- Checkout → **Cashfree sandbox simulator** (merchants-test.cashfree.com, UPI) → **"Payment successful — Order 2269871797764228 · ₹793 paid"** confirmation screen.
- Immediately after, the **cart badge still read 3**, and My Orders showed **#2269871797764228 "Confirmed"** (backend PAID) — so the order settled but the purchased items stayed in the cart. (A separate order on the list reads "Payment pending", so the lifecycle mapping itself is fine.)

### Root cause
V2 **preserves the cart through order placement** (the idempotency-ref model: the same basket resumes the same order), unlike the New App/legacy which emptied the cart when the order was *created* (`api-submit-checkout`). On PAID the checkout only called `refresh()` (re-**read** the cart), on the stale assumption *"the backend empties the cart on a paid order"* — which does not hold for this flow. Nothing ever called the existing clear path (`/api/cart/clear` → `api-clear-cart-items`), so the purchased cart lingered.

### Change
- `lib/payment-flow.ts` — pure, unit-tested gate `shouldClearCart(phase, outcome)`: true **only** in the `result` phase with a `PAID` outcome.
- `app/checkout/page.tsx` — one at-most-once effect clears the cart (`clearCart()` → `api-clear-cart-items`) when the gate holds; covers all three PAID entry points (place-response, poll result, late EXPIRED→PAID). Removed the two misleading `void refresh()` cart-clears.

### Behaviour guarantees
Clears **only** after backend-confirmed PAID (the SDK callback is never consulted); never for pending/failed/dropped/uncertain; retry/resume (ACTIVE) and late-payment-success preserved; duplicate-order prevention (idempotency) untouched; the GA4 purchase snapshot (captured at placement) intact.

### Tests / verification
`typecheck` clean; full suite **786 passing** (+3 for `shouldClearCart`, incl. "never clears for ACTIVE/UNKNOWN/EXPIRED/TERMINATED/null and never before the backend has spoken").
**Blocker (needs you):** end-to-end proof (real PAID → empty cart on the device) requires the branch **deployed to staging** and a **human sandbox payment** — I cannot complete a sandbox payment myself (card entry is disallowed; the net-banking simulator returns "Session Expired" for me; UPI is scan-only). The unit test covers the decision gate, not the full round-trip — not claimed as E2E.

---

## P2 — MOV / coupon progress indicator disappeared (MEDIUM)

### Root cause (from git history)
`RewardsTrack` (progress toward the ₹699 order minimum + the nearest coupon) was gated on `mode === 'server'` in commit **`63ec188`** ("close New App parity gaps found in staging testing"). But the order minimum applies to everyone and is the **same server figure (`summary.mov`) that drives the sticky "Add ₹X more" bar** — which is *not* gated. So when the shared cart reports the visitor as a guest (the storefront_v2 login doesn't yet mark the shared cart signed-in — a known auth-migration gap), the bar still showed "Add ₹403 more" while the whole track vanished.

### Change
- `app/cart/page.tsx` + `lib/coupon-offer.ts` — show MOV progress for **everyone** (mirroring the bar); keep coupon eligibility/apply **sign-in-gated** (`eligible` coupons only load when signed in, so a guest's offer/applied inputs are already null → the track shows just the MOV line). Extracted pure `shouldShowRewardsTrack()`.
- The backend's `summary.mov` stays authoritative; **no frontend MOV/coupon math added.**

### Tests / verification
`typecheck` clean; `coupon-offer` + `RewardsTrack` tests green (incl. "a guest below the minimum still sees the progress").
**Out of scope (noted):** a customer signed in only via storefront_v2 whom the shared cart still reports as guest sees MOV progress but not coupon eligibility until the shared-cart auth-token migration lands. **Blocker:** live-render confirmation needs the branch deployed (staging runs the deployed image).

---

## P3 — Gated-route noindex (FAST-FOLLOW)

### Root cause
`robots.txt` disallows `/cart /checkout /account` on prod, but a crawl-disallow does **not** guarantee de-indexing. `/cart`, `/checkout` and the account root/layout had **no server-side `noindex`** (only some account sub-pages did).

### Change
- `app/account/layout.tsx` — `robots: noindex,nofollow` on the account shell → covers every `/account/*`.
- `app/cart/layout.tsx`, `app/checkout/layout.tsx` — **new server-component pass-through layouts** carry the directive (the pages are client components and cannot export `metadata`).

### Verification (rendered HTML, dev server)
`/cart`, `/checkout`, `/account` each emit `<meta name="robots" content="noindex, nofollow">`. Server-rendered and viewport-independent → **identical on desktop and mobile**.

---

## P4 — Google Ads conversion CSP (FAST-FOLLOW)

### Root cause
The GTM-fired conversion/remarketing tag loads a **script** from `googleads.g.doubleclick.net` (via `googleadservices.com`). `script-src` allowed only `googletagmanager.com` + `sdk.cashfree.com`, so the script was blocked on every route (console evidence: `…viewthroughconversion/… violates … script-src …`).

### Change
- `next.config.js` — added **exactly** `https://www.googleadservices.com https://googleads.g.doubleclick.net` to `script-src`. `img-src`/`connect-src` already allow `https:`, so the conversion pixel + async beacon were never blocked. **No wildcard; no other directive or security header changed.**

### Verification (CSP response header, dev server)
`script-src … https://www.googletagmanager.com https://sdk.cashfree.com https://www.googleadservices.com https://googleads.g.doubleclick.net` — both hosts present; `frame-ancestors 'none'`, `X-Frame-Options`, HSTS, etc. unchanged.

---

## Remaining blockers (need you / a deploy)
1. **P1 E2E** — deploy `fix/cart-clear-on-paid` to staging, then complete one sandbox payment on the device and confirm the cart empties on PAID (and that a cancelled/failed attempt keeps it). I cannot complete a sandbox payment within the safety rules.
2. **P2 / P1 live render** — both need the branch on staging to see the behaviour (staging serves the deployed image, not these branches).
3. Deploy itself is gated on your explicit approval under the deploy contract — **not performed.**
