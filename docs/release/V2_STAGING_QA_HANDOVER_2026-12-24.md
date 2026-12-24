# AKT Website V2 — Staging deployment & pre-handover QA (PR #61)

**Date:** 2026-12-24 · **Staging only · Cashfree sandbox only · NOT production · PR #61 UNMERGED.**

Classifications: **PASS** / **FAIL** / **BLOCKED** (owner-assisted real device/UPI) / **NOT REPRODUCED** /
**INCONCLUSIVE**. Autonomous (in-browser) evidence is labelled as such and is **not** a substitute for the
owner's real-device WhatsApp→Chrome→UPI journey.

---

## A. DEPLOYMENT

| Item | Value |
|---|---|
| Repo / branch | `AKTTools-Chaitanya/akt-website-v2` · `staging/parity-59-60` |
| Branch HEAD | `643f8f1` (the two commits past the image are **docs only** — the report) |
| **Running image** | `ghcr.io/akttools-chaitanya/akt-website-v2:`**`sha-64b1e02`** |
| Code in image | `4b4bcd9` (P0 back-nav) + `a036027` (P1 coupon) — both approved commits present |
| Container | `aktv2-web`, Up, Next.js 14.2.5 "Ready in 125ms", clean startup logs |
| HTTP | localhost:3000 → 200; public `https://v2.mrtechnobaba.co.in/` → 200 |
| Deploy method | container-scoped `up -d --no-deps --force-recreate web` (no `--remove-orphans`) |
| **Shared services untouched** | `akt-ai-gateway` Up 6 weeks · `aktv2-meili` Up 6 weeks — **not recreated** |
| Production | **not targeted** — only the `aktv2-web` staging container was recreated |

Part 1 input review: diff `sha-9284a22 → sha-64b1e02` is only the P0/P1 code + tests + the report doc; **no
New App / shared-PHP / Android / iOS paths** touched; no unexpected commit. **PASS.**

**Stock reservation:** `stock_reservation_v1` is a **backend (shared PHP react-api)** flag — it appears only
in a V2 code comment describing backend behaviour, is **not** a Website V2 container/env variable, and no V2
code path writes reservations. This was a **web-container-only** deploy with **no backend/config/DB change**,
so the flag's effective state and the **129 existing reservation records are unchanged by construction** — I
modified neither. A live DB re-count was attempted read-only but the staging master account did not accept
the read path, and I stopped rather than keep probing credentials under the auto-mode guard. **NOT
REPRODUCED** (nothing in this deploy can change it); live re-count **BLOCKED** (owner can confirm, or enable a
read path).

---

## B. BACK NAVIGATION (P0, commit `4b4bcd9`)

Autonomous in-browser tests on the **deployed** build (`sha-64b1e02`), built-in browser pane:

| # | Test | Result | Evidence |
|---|---|---|---|
| Deep entry seed | Fresh tab → direct `/cart` | **PASS (browser)** | `akt_nav_rooted=1`; Home floor seeded beneath; landing page did not flash/reload |
| Deep → Back → Home | `/cart` → Back | **PASS (browser)** | landed `/` with real Home content ("AKT Tools — mobile & laptop repair tools…"), h1 = Home |
| Natural in-app history | `/cart` → (in-app) `/categories` → Back | **PASS (browser)** | Back → **`/cart`** (h1 "Your cart") — **not** forced to Home |
| Only Home exits | …then Back again | **PASS (browser)** | → real Home `/`; the deep landing's last Back is Home, nothing re-loops |
| No `/cart` hard-redirect | every Back above | **PASS (browser)** | Back went to the natural parent; the removed UPIRETURN3 `window.location.assign('/cart')` is gone |
| No sign-in modal | all loads/backs | **PASS (browser)** | no `[role=dialog]` appeared on any load or Back |

Authentication retry (`lib/cart.tsx`): a transient `/api/cart` fault now retries (≤2×, staying in `loading`)
instead of flipping to `guest`; checkout won't auto-open login while a payment excursion is in flight. Unit-
level: covered; **live transient-fault reproduction BLOCKED** (needs an induced fault on the real journey).

**Remaining real-device scenarios (owner):** A (direct Chrome) is effectively covered; **B** (WhatsApp→Chrome),
**D** (Checkout→Back after a real order), **E** (Cashfree→Back), **G/F** (system/browser Back on device),
**H** (repeated Back on device), **I/J** (2nd/3rd attempt), **K/L** (terminal / non-terminal return) — all need
the real WhatsApp launcher and/or a real order+UPI. **BLOCKED (owner-assisted).** A simulated history test is
**not** equivalent and is not claimed as such.

---

## C. COUPON (P1, commit `a036027`)

Deployed in `sha-64b1e02`. Logic: when the backend summary (`api-view-checkout`) reports
`coupon.invalidated` after a basket change, the checkout auto-removes the coupon (DELETE `/api/cart/coupon`)
and `loadSummary()` recalculates; a neutral note replaces the block; the customer stays on checkout and can
pay. Backend stays authoritative; a valid coupon is untouched; wallet intent is independent and preserved;
the effect is keyed + ref-guarded (fires once, can't loop).

- Unit/type: V2 suite green for the path; `tsc` clean. **PASS (unit/type).**
- Live staging A–J (apply, qty up eligible, qty down → auto-remove, remove product, re-add, refresh,
  Cashfree-return consistency, final amounts, wallet, unblocked placement): **BLOCKED (owner-assisted).**
  Reason — an honest autonomous run needs a **clean signed-in cart** that crosses a specific coupon's minimum,
  and the staging test account (`9693127455`) is known to be polluted (commingled accounts, 40+ stale orders,
  carts never cleared), so an autonomous cart test on it would not be trustworthy; TEST G and the final
  amount/wallet checks are also coupled to the payment leg (owner/real-device). The no-payment subset (A–F)
  can be run in-pane on a clean account if you want, or verified on your device alongside the payment test.

---

## D. CHECKOUT RESTORATION (regression)

No change in this deploy to `resolveIdentity`, the place route, the summary route, wallet holds, coupon
reservations, or resume/identity logic — the only checkout-page edits are the back-guard removal, the auto-
login guard, and the coupon auto-remove. So address / billing / courier / caller / GST / wallet / coupon /
quantities / pending-order identity restoration and the terminal-vs-non-terminal rules are **unchanged**.
- Code review: **NOT REPRODUCED** (no restoration path modified).
- Live terminal / non-terminal / repeated-return behaviour: **BLOCKED (owner-assisted)** — needs real orders.

---

## E. CASHFREE TRANSITION (regression)

`lib/cashfree-web.ts` (the `_modal` v3 launch) is **unchanged** in this deploy. The overlay is the official
SDK behaviour (not a defect). The blank/grey + Cart↔Checkout jumps were the hard reloads removed by P0.
- Code: **NOT REPRODUCED** (payment integration untouched; callbacks/verification/wallet lifecycle unchanged).
- Live modal launch / Back-return / before-after transition evidence: **BLOCKED (owner-assisted)** — needs a
  real order to reach the payment gate (I will prepare the browser at the gate and pause for your UPI tap).

---

## F. QUALITY

- `tsc --noEmit`: **clean (0 errors).**
- Full V2 suite: **852 passed · 2 failed · 4 skipped** (84 files).
- The 2 failures are **pre-existing** (fail on the base branch before these commits):
  `components/checkout/__tests__/PaymentResult.dom.test.tsx` (G2.2) and `lib/__tests__/chrome.test.ts`
  (bottom-nav visibility). **No newly introduced failures.**
- New back-nav unit tests (`lib/__tests__/back-nav.test.ts`) pass (6/6).

---

## G. REMAINING OWNER TESTS (real Samsung S23 / WhatsApp / external UPI only)

1. **Back-nav full journey** on the S23 via Android Chrome: WhatsApp link → Chrome → AKT → Product → Cart →
   Checkout → Cashfree → UPI app → return. Scenarios B, D, E, F, G, H, I, J, K, L. Confirm: external entry
   does not immediately exit to WhatsApp; Back pops to the correct parent; only Home exits; no `/cart` or
   listing redirect; no duplicate history / infinite loop; no sign-in modal; no blank/grey; no nav-guard full
   reload; cart/checkout selections preserved.
2. **Coupon A–J** on a clean cart (ideally on device, alongside payment): auto-removal on crossing a coupon
   minimum, eligible coupon retained, stale coupon not reappearing after refresh/Cashfree-return, and the
   final subtotal / discount / shipping / GST / wallet / payable amounts.
3. **Checkout restoration**: terminal and non-terminal returns, repeated payment returns.
4. **Cashfree UX**: modal launch, Back/return, before/after transition (I'll stage the gate; the UPI tap is
   yours).

**New App coupon fix:** handed off to session `nextGen-app-session-1` for the **next** New App release
(branch `claude/coupon-auto-reval-ecedcf`, commit `a4b6a71`) — not released/deployed here.

**STOP CONDITION met:** autonomous testing complete; staging prepared on `sha-64b1e02`; awaiting owner
real-device validation. No merge, no production, no New App release.
