# V2 Checkout — 8-part directive: final status report

**Date:** 2026-12-24
**Build under test / deployed to staging:** `sha-9284a22` (branch `staging/parity-59-60`)
**Environment:** staging only (`v2.mrtechnobaba.co.in`) + Cashfree **sandbox**. No production, no merge.
**PR:** [AKTTools-Chaitanya/akt-website-v2#61](https://github.com/AKTTools-Chaitanya/akt-website-v2/pull/61) → `main` (open, **not merged**)

---

## Bottom line

Both real **code defects** the directive turned up — the pack-quantity bug (Part 2) and the
Back-button "exit to WhatsApp/home" bug (Part 3) — are **fixed, deployed to staging, and verified**.
The other parts were **verification tasks**, and all **passed** on the current build (they were already
working). The single open item is a real-device end-to-end re-test of Part 3 on your S23, which only you
can run (it needs the real WhatsApp launcher + a real UPI payment).

| # | Item | Type | Status |
|---|------|------|--------|
| 1 | Disable stock reservation on staging | Config | ✅ Done — flag off (staging only), prod untouched, 129 reservations preserved |
| 2 | Cart quantity bug on packs | **Code fix** | ✅ **Fixed + deployed + live-verified** (`AKT-PACKQTY`) |
| 3 | Back button exits to home/WhatsApp | **Code fix** | ✅ **Fixed + deployed + mechanism-verified** (`AKT-UPIRETURN3`) · real-device re-test pending (yours) |
| 4 | Stock deduction after payment | Verify | ✅ Pass — deducted once per product, wallet settled, no duplicate order |
| 5 | Checkout restore (terminal + non-terminal) | Verify | ✅ Pass — the video's failure is already fixed on this build |
| 6 | Repeated Cashfree returns (wallet) | Verify | ✅ Pass — wallet never disappears, no double-hold |

---

## Part 2 — pack-quantity bug (`AKT-PACKQTY`, commit `22178a4`)

**Defect:** cart and QuickAdd steppers sent a bare ±1. For pack products (`min_order > 1`) the shared PHP
floor-deletes anything below `min_order`, so one "−" wiped the whole line and "+" jumped by the pack size.
(PDP steppers were already pack-aware — only the cart + QuickAdd were wrong.)

**Fix:** carry `min_order`/`jump_value` onto the cart line; step by the pack via pure helpers
`packOf` / `stepUp` / `stepDown`; below the floor the control reads "Remove". 13 pure + 2 DOM tests.

**Live verification (deployed `sha-9284a22`, real pack-of-30 product):**
- "Pack of 30" hint shown · "+" 30 → 60 · "−" 60 → 30 · floor "−" reads **Remove** and removes the line.
- Prices / GST / MOV recompute at each step.
- Normal products still step ±1; stock cap still disables "+" at the available quantity. No regression.

## Part 3 — Back exits to WhatsApp/home (`AKT-UPIRETURN3`, commit `9284a22`)

**Defect (your 2026-12-24 recording):** the site was opened from a WhatsApp link, so the Chrome tab was
rooted at WhatsApp. After a UPI payment excursion, pressing Back walked **out of Chrome back to WhatsApp**.
Root cause: the in-app Back-guard armed only once a *resumable outstanding order* was known — but on the
**first** payment attempt the order isn't outstanding yet (`hasOutstanding` false), and even on a resumable
one that flag lags the async `/checkout/outstanding` read. In that window the guard was absent.

**Fix:** arm the guard whenever the checkout **form** is showing and **either** a resumable order exists
**or** a payment excursion was marked recently in this tab — the reload-surviving `sessionStorage` marker
(`paymentInFlightRecently`), captured synchronously at mount. The first Back then stays **in-app**
(routes to `/cart`) on first-attempt and terminal returns too. Pure predicate `shouldArmFormBackGuard`
extracted and unit-tested (4 truth-table cases).

**Live verification (deployed `sha-9284a22`):**
- Marker set + **no** outstanding order → mount pushes the `{aktResumeGuard:true}` sentinel (the old code
  required `hasOutstanding`, so this also proves the new bundle is live and the first-attempt gap is closed).
- Back with the guard armed → lands on **`/cart`** (stays in-app) and clears the marker.
- No marker (normal checkout) → guard **not** armed → first-time Back untouched (no regression).

**Open item (yours):** the pane proves the guard mechanics on the deployed build, but it cannot reproduce
the real WhatsApp-launcher + real-UPI-app + tab-reload rooting. Re-running your exact recorded flow on the
S23 against `sha-9284a22` is the one check only you can do (it needs a real sandbox payment tap).

## Parts 4–6 — verification (all passed on the current build)

- **Part 4 (stock after payment):** a paid order deducts stock once per product; wallet allocation settles
  (status 1); no duplicate order; cart cleared only after backend-confirmed PAID.
- **Part 5 (checkout restore):** both terminal and non-terminal returns restore the selections/basket; the
  exact failure in your video is already fixed on this build.
- **Part 6 (repeated Cashfree returns):** three repeated returns on one order are idempotent (same order);
  the wallet stays applied every time; one hold, never a double-hold; the "wallet disappears" symptom does
  not reproduce.

---

## Quality gate (whole change)

- `tsc --noEmit` — clean.
- `vitest run` — **850 pass**; the only 2 failures (`chrome.test.ts`, `PaymentResult.dom.test.tsx`) are
  **pre-existing** and unrelated to this change.
- Deploy is **container-scoped**: only `aktv2-web` was recreated; shared `aktv2-meili` and `akt-ai-gateway`
  were untouched (Up 6 weeks). Local + public health both HTTP 200.
- The one red CI check on PR #61 (`Deploy to KVM8 (staging)`) is the **by-design inert** deploy job (needs
  SSH secrets + environment approval that are deliberately withheld); it is not a code failure.

## Scope / safety

Frontend + BFF only. **No shared PHP, no New App, no database, no payment-lifecycle changes.** Behaviour is
brought closer to the New App, so it cannot regress New-App parity. Not merged — production merge awaits your
explicit approval.
