# V2 Checkout — 8-Part Payment/Checkout Investigation (b2727d7, staging)

**Date:** 2026-12-24 · **Build:** `b2727d7` (deployed to staging `aktv2-web`, GHCR `sha-b2727d7`) ·
**Env:** V2 staging `https://v2.mrtechnobaba.co.in` + Cashfree **SANDBOX** only · **Account:** test
`9693127455` / `testparked@gmail.com` (OTP backdoor, no SMS). **No production, no merge, no new deploy.**

Scope: reproduce on the latest build the two owner videos (cart-quantity `09.40.42`, checkout-resume +
back-to-home `09.40.48`, both recorded on a prior build) and run the owner's 8-part directive. The Cashfree
sandbox payment at Part 4 was completed by the **owner** in the pane (card/OTP entry on a hosted site stays
with a human); every other step was automated and verified in the DB.

---

## Scorecard

| Part | Area | Result |
|------|------|--------|
| 1 | Disable stock reservation on staging (authorized change) | **DONE** |
| 2 | Cart quantity decrement/increment | **FAIL (pack products)** · PASS (normal) |
| 3 | Back navigation | PASS (normal) · exit-to-home **ROOT-CAUSED, not reproducible in pane** |
| 4 | Stock validation + deduction after paid | **PASS** |
| 5 | DEFECT A/B restore (terminal + non-terminal) | **PASS** |
| 6 | Repeated Cashfree returns (wallet) | **PASS** (no disappearance) |
| 7 | Latest build / sandbox / no prod | **ADHERED** |
| 8 | This consolidated report | — |

**One real defect found: Part 2 pack-product cart quantity.** Everything else on b2727d7 behaves correctly;
the resume/wallet/restore behaviour in the videos is already fixed on this build.

---

## Part 1 — Disable stock reservation on staging (authorized change) — DONE

- Mechanism: 100% PHP/DB-side, gated by DB flag `stock_reservation_v1` in `akt_feature_flag_tbl.enabled`
  (shared react-api). website_v2 has **no** env/config toggle. Reserve runs inside `api-submit-checkout`
  (`Product::submitcheckout_post`) → writes `akt_stock_reservation_tbl`.
- **Before:** staging `enabled=1` (ON — differed from the repo doc's "0"); prod `enabled=0` (OFF).
- **Change:** `UPDATE akt_feature_flag_tbl SET enabled=0, updated_by='claude-owner-disable-staging-2026-12-24'
  WHERE flag_key='stock_reservation_v1'` on **`akinfotools-staging` only** (1 row).
- **After:** staging `0`, prod still `0` (prod row untouched, `updated_by` unchanged). 129 active reservation
  rows **preserved** (not deleted). Survives container recreation (DB-side). Related `stock_resv_*` flags not
  touched.

---

## Part 2 — Cart quantity — FAIL for pack products, PASS for normal

**Reproduced the `09.40.42` video deterministically on b2727d7.**

- **Normal product** (min_order=1), Relife `pro_id 10333`: `PATCH /api/cart/items/10333 {qty:3→2}` → 200,
  line updates correctly. Decrement/increment/remove all PASS.
- **Pack product** (min_order>1), SAMSUNG J7 NEXT `pro_id 7324` (pack-of-30, min_order=30, ₹81): one "−" tap
  **deletes the whole line** (cart 4 items/36 pieces → 3 items/6 pieces). Deterministic API:
  `PATCH /api/cart/items/7324 {qty:29}` → 200 `ok:true` but the returned cart has **no** line 7324.
  Mirror `{qty:31}` → qty becomes 60 (jumps by min_order).

**Root cause (shared PHP + V2 cart):**
- `old-php-source/approot/modules/react-api/controllers/Product.php:1542`
  `$added_quantity = (($checkProduct->min_order > 0) && $quantity == '1') ? $checkProduct->min_order : $quantity;`
  and the floor-delete at `Product.php:1630`.
- V2 `lib/cart.tsx` `fromServer` **drops** `min_order`/`jump_value`, and the cart stepper always sends
  **delta = 1**. For a pack, decrementing from the floor computes `qty − min_order = 0` → whole line deleted;
  incrementing jumps by `min_order`.

**Minimal fix (V2-only, no shared PHP change):** in `lib/cart.tsx`, preserve `min_order`/`jump_value` in
`fromServer`, drive the stepper by the pack step (so "−/+" move by `min_order`), and at the floor make "−"
a deliberate **remove** (confirm) rather than a silent delete. **Regression risk:** pricing/subtotal and
coupon-MOV recompute must be re-checked for packs after the stepper change. *No fix applied — pending owner
approval per Part 8.*

---

## Part 3 — Back navigation — PASS (normal) · exit-to-home root-caused

- **Normal browser Back** Cart→Checkout→Back → returns to `/cart` cleanly. **PASS.** During the Part 5/6
  Cashfree cycles, every back-out returned **in-site** to `/checkout` (never exited to home).
- **Exit-to-home** (video `09.40.48`) root cause: Cashfree runs as an in-page `_modal`
  (`lib/cashfree-web.ts:182-202`, `redirectTarget:'_modal'`) with no return route; the UPI leg leaves Chrome
  and the return **reloads the tab**, erasing the in-memory `pushState` sentinel (AKT-UPIRETURN3,
  `app/checkout/page.tsx:693-706`); `app/cart/page.tsx:69` `router.replace('/checkout')` collapses `/cart`
  off the back stack; header Back = `components/MobileTopBar.tsx:56` `router.back()`.
- The exit-to-home needs the **external-launcher + reloaded-tab** condition, which the in-app browser pane
  cannot reproduce. **ROOT-CAUSED, not reproduced here.** Owner's directive: root-cause before any global
  history workaround — done; no workaround applied.

---

## Part 4 — Stock validation + deduction after paid — PASS

Owner completed a Cashfree **sandbox** card payment (VISA test card `4706 1312 1121 2123`, Simulator OTP
`111000` → Success).

- **PAID order `2275761798089575`** · amount paid **₹5,990** = `order_value 10490 − wallet 4500`
  (internally consistent, no overcharge). All 3 lines `order_status=1, payment_status=1,
  cashfree_order_status=PAID`, `agent_id=28` (Priya), `shipping=99` (Borzo), `stock_issue=0`.
- **Stock deducted:** `akt_stock_deduct_claim_tbl` rows 808/809/810 (pid 12024/12696/10333) claimed
  10:50:18–19, right after payment 10:49:36 — **one claim per product** (idempotency ledger ⇒ single
  deduction). Current qty matches ordered deltas (Relife 10333 →1 for qty 3; WEMON 12024 →11 for qty 1;
  K1 12696 →32 for qty 2). With reservation OFF (Part 1), deduction occurs **only** at payment success.
- **No double-deduction**, **no duplicate PAID order** (only `089575` is PAID).

---

## Part 5 — DEFECT A/B restore (terminal + non-terminal) — PASS

Scenario: delivery Karnataka (59330), **different** billing Delhi (59327), Borzo ₹99, agent Priya (28),
wallet ₹4,500, coupon D6REMOVE → pay ₹5,990.

- **Terminal return** (backed out → "Order closed"): re-entering `/checkout` restored **every** field on
  screen (Karnataka, Delhi billing "Different", Borzo, Priya, wallet, D6REMOVE) with a **fresh "Place order"**
  (DEFECT A — terminal order restores selections with a fresh ref, not a dead "Continue payment").
  `/api/checkout/outstanding` → `order_id:null, resumable:false` + all selection fields incl.
  `billing_address_id:59327` (DEFECT B). Backend: **no duplicate order**; wallet hold **released** (status 2),
  balance intact.
- **Non-terminal return** (resumable): restored the same fields, wallet shown "Applied · safe, released if the
  payment doesn't complete", button "Continue payment".
- **PASS both ways** — this is the exact failure in video `09.40.48`, now fixed on b2727d7.

---

## Part 6 — Repeated Cashfree returns (wallet) — PASS

Owner's report: "1st Back fine, 2nd fine, 3rd Back wallet disappears." **Does not reproduce on b2727d7.**
3 consecutive place/continue → back-out cycles:

- Every attempt kept Karnataka / Delhi billing / Borzo / Priya and **wallet ₹4,500 applied**; coupon D6REMOVE
  preserved.
- Attempts 2 & 3 (Continue payment) **resumed the same order** `2275761798088658` (idempotent) — **no
  duplicate orders**.
- Wallet: exactly **one** active hold (`akt_wallet_tbl #16405`, ₹4,500, status 0). **Net held = ₹4,500, no
  double/triple hold.** (A ₹500 order in the window was another account's traffic on the shared box.)
- That order later expired cleanly (session timeout) → hold **released** (status 2), balance restored —
  consistent with Part 5.

---

## Part 7 — Constraints — ADHERED

Latest build only (`b2727d7`); Cashfree **sandbox** only; **no** production touch, **no** merge, **no** new
build/deploy. The only write was the Part-1 staging feature-flag row (scoped to `akinfotools-staging`).

---

## Wallet-integrity summary (money proof)

`akt_wallet_tbl` for `testparked@gmail.com`:

| id | order | type | amt | status | meaning |
|----|-------|------|-----|--------|---------|
| 16406 | 089575 (PAID) | minus | 4500 | **1** | settled spend ✓ |
| 16405 | 088658 (expired) | minus | 4500 | **2** | released ✓ (not consumed) |
| 16403 | 087671 (terminal) | minus | 4500 | **2** | released ✓ |
| 16402/16401/16400 | older | minus | 4500 | **2** | released ✓ |

Balance = 9000 credit − 9000 settled = **₹0** (correct: pre-order available ₹4,500 − this ₹4,500 spend).
**No abandoned/expired order ever consumed wallet money** — only the one PAID order did.

---

## Recommendation

1. **Fix Part 2 pack-product cart quantity** (V2-only `lib/cart.tsx` change above) — the single real defect.
   Re-verify pack pricing/subtotal/coupon-MOV after the change.
2. Parts 3 (exit-to-home) — decide whether to add a Cashfree return route rather than a global history
   workaround; root cause documented, no code change yet.
3. Everything else on b2727d7 is correct; the video regressions (terminal restore, repeated-return wallet) are
   already fixed. **No further build/deploy/merge until owner approves** (per directive).
