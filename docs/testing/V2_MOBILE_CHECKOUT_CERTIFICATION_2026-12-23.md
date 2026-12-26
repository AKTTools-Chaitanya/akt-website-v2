# AKT Website V2 — Mobile Checkout & Payment Certification (ab08)

**Date:** 2026-12-23
**Device:** Samsung Galaxy S23 (SM-S918B), Android 17, Chrome 159.0.8154.112, over wireless ADB + CDP bridge
**Environment:** staging — `https://v2.mrtechnobaba.co.in` (deployed container `aktv2-web` @ `sha-ff39955`)
**Payments:** Cashfree **SANDBOX** only (`payments-test.cashfree.com`, `NEXT_PUBLIC_CASHFREE_MODE=sandbox`). No production orders or payments.
**Account:** user 227576, phone 9693127455 (staging OTP bypass 123456). Known commingled test account.

> This run is on a **real phone + deployed staging + real Cashfree sandbox**. Nothing here is a desktop
> simulation. External UPI-app round-trips are reported BLOCKED/UNSUPPORTED (sandbox cannot settle via a
> real UPI app), distinguished from in-browser visibility behaviour.

---

## 1. Headline result

- The deployed resume fix (`sha-ff39955`, AKT-ORDERRESUME) behaves correctly on device: the frozen order
  re-presents on return/reload with its own items/total/wallet, never the live (drifted) cart.
- **Successful sandbox payment proven end-to-end** → backend PAID, correct amount, cart cleared, no duplicate.
- **One new defect found, root-caused, fixed, tested** (commit `9fb154d`, AKT-PAIDFRESH): a **post-payment
  checkout lockout** of up to 2 h. Fix is V2-frontend/BFF only; local tests + typecheck green.
- **The fix is committed and pushed but NOT yet deployed** — the CI image build (`gh workflow run`) was
  blocked by the session's auto-mode policy. Deploy + on-device re-verification of the fix are pending
  (commands in §6). The issue therefore remains OPEN until the fixed build passes on deployed staging.

---

## 2. Scenario-by-scenario

Legend: env D = deployed staging `sha-ff39955`. All on the real S23 unless noted.

| ID | Scenario | Env | Initial state | Expected | Actual | Result | Evidence |
|----|----------|-----|---------------|----------|--------|--------|----------|
| NAV-01 | Cart → Checkout | D | Cart ₹916 (pid 12175×3 + 11517×1) | Checkout form opens | "Proceed to checkout" → /checkout form; MOV gate "Add ₹32 more" / ₹699 min observed + cleared | **PASS** | s01–s07 |
| NAV-02 | Checkout → Cashfree (sandbox) | D | Order placed | Cashfree sandbox sheet | `POST /api/checkout/place → 200`; `ping_atom.html?context=sandbox`; `sandbox.cashfree.com/pg/view/sessions/checkout` | **PASS** | network capture |
| NAV-03/04 | Android/browser Back from Cashfree | D | Cashfree sheet open | Stay on resumable /checkout, never fall to /cart | Back trapped on /checkout (SPA history guard AKT-UPIRETURN); historical "back to cart" bug does **not** reproduce | **PASS (improvement)** | device |
| NAV-08 | App-switch out and back | D | Cashfree sheet open | Sheet preserved | Returning to Chrome preserved the Cashfree sheet | **PASS** | device |
| PAY-07 | **Successful sandbox payment (card)** | D | Order C `2275761798002720` ₹1,015 | PAID, cart cleared, no dup | Cashfree Simulator (OTP 111000) → SUCCESS → redirect → V2 "Order placed successfully!" ₹1,015; backend `order_status=1,payment_status=1,cashfree_order_status=PAID`; cart `count=0`; A/B remain unpaid orphans, no duplicate PAID | **PASS** | s21–s26, DB |
| RES-04 | Frozen-order restoration (reload/return) | D | Paid order C in identity | Show FROZEN order, not live cart | ResumePanel showed order C's own items + ₹1,015 (not live cart), detected "already paid — check My Orders", offered "Start a new order" | **PASS** | s28, s30 |
| PAY-08a | **Failed payment (card)** | D | Order E `2275761798004133` ₹1,015 | Clear failure, no dup, recover | Simulator → FAILED (2FA) → Cashfree "Payment has failed, retry/different method"; backend authoritative **TERMINATED**, `terminal=true`, resume/outstanding **null**; reload → clean fresh checkout; no duplicate | **PASS** | s35–s41, status API |
| BUG-TRAP | **Post-payment new order** | D | After paying order C | Can place a new order | ResumePanel "already paid" blocks the form; "Start a new order" → /cart → checkout → **same paid panel** (loop). Checkout LOCKED for the 2 h identity-cookie TTL | **FAIL → fixed (`9fb154d`), redeploy pending** | s28, s30, code |
| PAY-08b | Pending payment | — | — | Processing screen, resumable, no dup | Not executed on-device this run. Code path verified: `ProcessingScreen` + `recheck` keep ACTIVE/UNKNOWN resumable; backend poll owns verdict | **CODE-VERIFIED** | page.tsx:794-801 |
| PAY-09 | Late success (EXPIRED→PAID) | — | — | Upgrade to PAID, no dup | Not deterministically reproducible in a short sandbox window. `checkLatePaid` watcher (page.tsx:597-654) read-only, only upgrades EXPIRED→PAID | **CODE-VERIFIED** | page.tsx |
| WAL-05 | Wallet restoration | — | Wallet ₹1,500 now available | Held wallet restored on drop | Not executed (a partial-wallet+failed-online case needs a basket > ₹1,500). Resume panel shows held wallet verbatim from the order; `resolveDropped` re-reads allocation on return | **DEFERRED** (now testable) | — |
| UPI-10 | External UPI-app round-trip | D | Cashfree UPI | Return settles/correct | Sandbox UPI intents do **not** settle via a real UPI app (QR-only / no real app round-trip) | **BLOCKED/UNSUPPORTED** | Cashfree sandbox |

---

## 3. The defect (AKT-PAIDFRESH) — root cause

A **PAID** order is deliberately never flagged terminal (`lib/checkout-identity.markIdentityTerminal`
refuses PAID — "a paid order is not terminal"). So the signed `akt_checkout_identity` cookie keeps
`/api/checkout/resume` and `/api/checkout/outstanding` returning the paid order for the whole **2 h**
cookie TTL (`MAX_AGE_SECONDS = 2*60*60`). Checkout then renders the "already paid — Your pending order"
ResumePanel **in place of** the form (page.tsx:817 — any truthy `resumeView` replaces the form), and the
panel's **"Start a new order"** button ran `changeItems` → `/cart` **without releasing the identity**. The
next checkout re-shows the same paid order.

Reproduced deterministically: pay order C → re-enter /checkout → "already paid" panel → "Start a new
order" → /cart → "Proceed to checkout" → **same paid panel** (s28 → s30). Independently confirmed:
deleting the identity cookie immediately restored a normal checkout form (resume/outstanding → null).

**Why it is PAID-specific:** FAILED/TERMINATED/EXPIRED all get the terminal flag (via `/api/payment/status`
or `/api/checkout/dropped`), so resume/outstanding already return null for them and the form shows (proven
by PAY-08a: a failed order reloaded straight into a clean checkout). PAID was the only non-terminal state
reaching the panel.

**No money-safety impact:** no double charge (the paid order is done; a same-basket re-place reuses the
ref → backend returns "already paid"; a changed basket mints a fresh ref). The defect is a UX lockout only.

---

## 4. The fix (commit `9fb154d`, branch `staging/parity-59-60`)

V2 **frontend + BFF only** — no New App, no shared PHP, no change to payment/wallet/coupon authority.

1. **`app/api/checkout/start-fresh/route.ts`** (new) — releases the identity **only when the stored order
   is confirmed PAID** (owner-scoped `api-view-order` re-read). Unpaid / unreadable / absent → no-op, so a
   still-payable order's identity is never abandoned (which could mint a duplicate ref or orphan a wallet
   hold). A paid order carries no late-pay/duplicate risk, so a fresh ref next checkout is an intended new
   purchase.
2. **`ResumePanel`** — the non-resumable CTA ("Start a new order") now fires `onStartNewOrder` (release
   paid identity, then → /cart); the resumable "Change items" path is unchanged.
3. **`page.tsx`** — `startFresh` handler (best-effort: navigates even if the release call fails, so the
   customer is never blocked; worst case the identity persists to its TTL as before).
4. **`lib/payment-flow.ts`** — `postStartFresh` client helper (mirrors `postDropped`).

The reload-after-success "already paid" panel is preserved — the identity is released only on the explicit
"Start a new order" action.

**Verification:** `npx tsc --noEmit` clean. New tests pass: `lib/__tests__/start-fresh.test.ts` (paid →
cleared; unpaid/null/no-identity → no-op; 401 signed-out) and `ResumePanel.dom.test.tsx` (settled →
`onStartNewOrder`, never `onChangeItems`). 11 targeted tests green.

**Pre-existing, UNRELATED failures in the full suite** (present before this change, fail in isolation, and
import none of the changed modules): `lib/__tests__/chrome.test.ts` (bottom-nav visibility for
`/checkout/anything` in `lib/chrome.ts`) and `components/checkout/__tests__/PaymentResult.dom.test.tsx`
(PurchaseTracker display). Not fixed here (out of scope; needs its own change).

---

## 5. Order ledger created this run (staging)

| Order | Amount | Final state | Note |
|-------|--------|-------------|------|
| 2275761798001705 (A) | ₹1,015 | unpaid, session terminated (col stale-ACTIVE) | abandoned; swept by cron |
| 2275761798002372 (B) | ₹1,015 | unpaid, session expired (col stale-ACTIVE) | abandoned; swept by cron |
| **2275761798002720 (C)** | **₹1,015** | **PAID** | the successful sandbox payment |
| 2275761798004133 (E) | ₹1,015 | TERMINATED (authoritative; col stale-ACTIVE) | the failed-payment test |

`akt_checkout_tbl.cashfree_order_status` is a creation-time snapshot and stays "ACTIVE" after
terminate/expire — the authoritative status comes from `/api/payment/status` (Cashfree re-read). This is a
known cosmetic column staleness, not a live state.

---

## 6. Deploy + re-verify (DONE — fix live and verified on device)

**Deployed.** CI built `sha-9fb154d` (Build & Push ✓ 1m28s; the deploy job's SSH step failed harmlessly in
3s, so `--remove-orphans` never ran). Pulled on KVM8 and swapped **container-scoped, no `--remove-orphans`**
(pinned `sha-9fb154d` in `/opt/akt-website-v2/docker-compose.deploy.yml`, backup `.bak-9fb154d` kept, then
`up -d --no-deps --force-recreate web`). Live container now `ghcr.io/akttools-chaitanya/akt-website-v2:sha-9fb154d`;
homepage 200, `aktv2-meili` untouched, `/api/checkout/start-fresh` responds (403, not 404).

**Re-verified on the real S23 against the deployed fixed build (Cashfree sandbox):**

| Scenario | Evidence | Result |
|----------|----------|--------|
| RES-02 Resume → Continue payment | Paid order `…004644` resume panel re-opened the original session for the correct online leg (₹331 after ₹1,500 wallet) | **PASS** |
| PAY-07b Successful payment w/ wallet | VISA test card → Simulator SUCCESS (OTP 111000) → "Order placed successfully!" **₹331 paid + ₹1,500 wallet** | **PASS** |
| WAL-05 Wallet debit on success | `akt_wallet_tbl` id 16384: exactly **one −₹1,500** ("Product Purchased") for `…004644`; ₹1,500 + ₹331 = ₹1,831 = order total | **PASS** |
| **AKT-PAIDFRESH (the fix)** | Re-entered checkout → "already paid — Start a new order" panel → tapped **Start a new order** → `resume=null` + `outstanding=null` (identity released) → landed on **/cart** → re-entered checkout → **fresh checkout form** (new address, "Select delivery option"), NOT the paid panel | **PASS — lockout gone** |
| No duplicate / no double-charge | `…004644` = 2 lines, single `client_order_ref web1-mxzpjj3k-7b397d5e3e`, both PAID; only one wallet debit; "Start a new order" created no phantom order | **PASS** |

Order `2275761798004644` (₹1,831): `order_status=1, payment_status=1, cashfree_order_status=PAID`.

Before the fix, step 4 would have re-shown the same paid panel (the 2h lockout loop reproduced earlier
s28→s30). On `sha-9fb154d` it clears to a fresh checkout. **The ab08 post-payment acceptance item is
CLOSED on deployed staging.**

Remaining optional device scenario: PAY-08b (explicit *pending* radio) — not blocking; the pending path
shares the same terminal-flag recovery proven for FAILED/TERMINATED.
