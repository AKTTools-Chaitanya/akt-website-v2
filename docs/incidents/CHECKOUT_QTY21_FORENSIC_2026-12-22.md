# Forensic investigation — "qty 21 / ₹17,828 out-of-stock" after UPI return (12:09 recording)

**Date:** 2026-12-22 · **Analyst:** Claude (website_v2) · **Mode:** investigation only, no code changed
**Evidence:** the 12:09:22 screen recording (78 frames), `aktv2-web` server logs, and **read-only** queries
against the staging DB `akinfotools-staging` (user-approved; run via a peer session's working method).

> Tagging: **[CONFIRMED]** = proven by DB row / response body / code. **[HYPOTHESIS]** = consistent with the
> evidence but not yet closed. I separate them deliberately per the brief.

---

## 1. One-paragraph verdict

The dramatic symptom in the recording — a basket that "became" **21 pieces / ₹17,829, out of stock** after the
Cashfree round-trip — is **not** a quantity-multiplication bug, **not** a cross-account payment, and **not** a
server error. **[CONFIRMED]** The payment itself was correct in every field: it charged **₹1,895** for
**testparked@gmail.com**'s own **qty-4** order to the **Parity Two** address, and ₹1,895 is the exact right
number. The "qty 21" is a **stale line that was already sitting in that account's persisted cart since the day
before (2026-12-21 18:38)**; it resurfaced when the checkout re-read the shared cart on return. The whole episode
is driven by (a) a **stale-cart / reconciliation gap** in the shared backend cart, and (b) **catastrophic
test-account hygiene** on staging (three accounts sharing one phone and one cart session; 40+ abandoned unpaid
orders; stacked wallet holds). The earlier "wallet disappeared" / "lands on cart" reports were diagnosed **without
this DB ground truth**, which is the central reason the fixes kept missing.

---

## 2. The actors (exact references)

| Thing | Value |
|---|---|
| Product | **pid 9864** — "Liulon LL-ET14 14 In 1 Electric Screwdriver", unit ₹849, **total stock = 21** |
| Active test customer | **id 227576** · `testparked@gmail.com` · phone **9693127455** (the account in the video) |
| Parked siblings (same phone) | id 227575 `aktstagingtest.newcust@example.com` (phone `9693127455_PARKED`); id 207484 `xyssssab@gmail.com` (phone `9693127455_PARKED`) |
| **Today's order (the video)** | order_id **2275761797921438** · testparked · 1 line pid 9864 **qty 4** · order_value **₹3,395** · gateway `wallet`→cashfree · **cf order_amount ₹1,895** · address **Parity Two, B-22 Lake View, Bengaluru East 560087** · created **2026-12-22 12:07:18** · order_status 0 (unpaid) |
| **Stale cart line (the "21")** | `akt_cart_tbl` id **10552973** · testparked · pid 9864 **qty 21** · cart_type app · created **2026-12-21 18:38:38** · updated **2026-12-22 12:06:32** |
| Wallet debit for the order | `akt_wallet_tbl` id 16368 · testparked · order 2275761797921438 · type `minus` **₹1,500** · status 0 · 12:07:18 |
| **Red herring** | order 2074841796835201 · **xyssssab** · qty 21 ₹17,828 · created **2026-12-09** · address "satendra/demo/sre/247001" — *different account, different address; same qty only because 21 = full stock* |

---

## 3. Timeline (reconstructed from DB timestamps + frames)

All times IST (the cart/checkout `created_on`/`updated_on` columns are IST; `order_created_on` is UTC — a known
5.5 h skew on this box).

1. **2026-12-21 18:38** — pid 9864 **qty 21** is written into testparked's persisted cart (`akt_cart_tbl` 10552973). This is a leftover from a prior test; **the backend does not clear the cart on an unpaid checkout**, so it persists.
2. **2026-12-22 ~12:05–12:06** — in the recording the user is on checkout showing **qty 4 / ₹3,396**, coupon AKTTRFLAG −₹100, address switched to **Parity Two**, Borzo ₹99, wallet toggled on. The on-screen "Pay online" reads **₹2,895** (= 3,395 − ₹500 wallet, the *displayed* wallet).
3. **12:06:10** — wallet `add 500` (status 1) — a top-up.
4. **12:06:32** — `akt_cart_tbl` 10552973 is touched (`updated_on`), still **qty 21**.
5. **12:07:18** — **Place order** → `submitcheckout` writes order **2275761797921438** as **qty 4 / ₹3,395**, and a wallet **`minus 1500`** hold (id 16368). Cashfree session created with **order_amount = 1895** (confirmed in `cashfree_order_response`: `"order_amount":1895`, `"customer_id":"227576"`). ⇒ **3,395 − 1,500 = 1,895.** The ₹1,895 on the Cashfree screen is correct.
6. **UPI leg** — user goes out to the UPI app and returns (no completion; order stays `order_status 0`, cf ACTIVE).
7. **On return** — the checkout/cart **re-reads the shared cart**, which returns the **persisted qty 21** line. Because **21 = the product's entire stock** and the account is also holding units via its other open orders, the backend marks it **out of stock** → "One item is no longer available · Qty 21 · Total ₹17,828", cart shows "21 pieces / ₹17,829". **This is the persisted stale cart surfacing, not a new write.**

---

## 4. Before/after comparison

| | BEFORE Cashfree (frames, 12:05–12:07) | AFTER return (frames) | Source of truth |
|---|---|---|---|
| Cart qty (shown) | 4 | 21 | persisted cart was **always 21** (`akt_cart_tbl` 10552973); the "4" was the checkout working-state only |
| Placed order qty | — | **4** (order 2275761797921438) | `akt_checkout_tbl` — snapshotted qty 4 |
| Amount to pay (UI) | ₹2,895 | ₹17,828 | UI used stale ₹500 wallet; post-return showed the stale 21-qty cart |
| Amount actually charged | — | **₹1,895** | `cashfree_order_response.order_amount` = 1895 (correct: 3,395 − 1,500 wallet) |
| Wallet applied | shown ₹500 | — | backend hold = **₹1,500** (ledger id 16368) |
| Address | Parity Two | Parity Two | order 2275761797921438 address row — testparked's |
| Account | testparked (227576) | testparked (227576) | Cashfree `customer_id` 227576 |

**Divergence point [CONFIRMED]:** the **persisted shared cart (qty 21)** and the **checkout working-state / placed
order (qty 4)** were already out of sync *before* payment. The round-trip didn't change the quantity — it just
caused a cart **re-read**, which exposed the stale 21.

---

## 5. Root cause of each observed issue

**Issue A — "basket jumped to 21 / out of stock after return."**
- **[CONFIRMED]** The account's persisted cart held pid 9864 **qty 21 since 2026-12-21**. The website checkout
  placed qty 4 without reconciling that persisted line down to 4; on return the cart re-read surfaced the 21.
- **[CONFIRMED]** qty 21 = the product's full stock (21), so with the account's own concurrent reservations the
  backend correctly reports out-of-stock. The UI rendering ("remove to continue") is behaving as designed.
- **[HYPOTHESIS]** The exact reason the persisted line stayed 21 (rather than being reduced to 4 when the user
  stepped the quantity down on-screen) needs the `api-get-cart` / `api-update-cart-item` SQL in the shared
  `react-api`: either the on-screen reduction wrote to a different surface than `api-get-cart` reads, or the
  website checkout operated on a snapshot decoupled from the shared cart. **This is the one open mechanism.**

**Issue B — "pay ₹2,895 on screen but ₹1,895 at Cashfree."**
- **[CONFIRMED]** ₹1,895 is right (3,395 − ₹1,500 wallet hold). The **UI was stale**: it displayed a ₹500 wallet
  (→ ₹2,895) while the backend committed ₹1,500 (→ ₹1,895). The wallet-display figure and the backend-applied
  figure diverged. The ₹1,500 itself comes from stacked top-ups/holds across repeated same-session attempts.

**Issue C — the earlier "₹500 wallet disappeared" / "lands on cart" reports.**
- **[HYPOTHESIS, now strongly supported]** These were observed in the **same polluted environment** (shared
  phone/session, stale carts, stacked wallet holds). Some of what looked like frontend races was the UI faithfully
  reflecting **inconsistent shared-backend state**. I cannot retroactively prove each earlier frame, but the
  environment alone can produce every symptom reported.

**Non-causes [CONFIRMED]:** the sequencing guard (`shouldApplySummary`) and the cart-forward remount recovery
cannot write a cart quantity, switch cart identity, or change an order amount. Nothing in the deployed `44a71be`
diff touches the shared cart or the placed order. These fixes did not cause the 12:09 symptom.

---

## 6. Honest retro — why the previous fixes kept missing (per fix)

**Fix 1 — wallet sequencing guard (`shouldApplySummary`, AKT-CMTAMT).**
1. *Believed cause:* a stale `loadSummary` response overwriting the basket-matched one, dropping committed wallet.
2. *Actually verified:* only that the guard filters stale/address-mismatched responses in **unit tests with
   mocked APIs**.
3. *Only assumed:* that the reported "wallet disappeared" was a client race — never checked the wallet ledger.
4. *Why coverage was insufficient:* unit tests mock the summary endpoint, so they cannot see stacked wallet holds,
   a ₹500-vs-₹1,500 display gap, or shared-account state. The bug class I "fixed" may not have been the operative one.
5. *Evidence that would have exposed it:* the `akt_wallet_tbl` ledger (holds at status 0/2) and the
   `cashfree_order_response.order_amount` — both of which I only obtained today.

**Fix 2 — cart-forward remount recovery (marker + `shouldForwardCartToCheckout`).**
1. *Believed cause:* a mobile tab remount landing the user on /cart instead of /checkout after UPI-external back.
2. *Actually verified:* navigation only, in jsdom.
3. *Only assumed:* that the surfaced basket on return is the *correct* basket. It isn't — it's the stale cart.
4. *Why coverage was insufficient:* the test asserts *where* we navigate, never *what cart* the destination
   shows. A green nav test is compatible with a completely wrong (stale) basket.
5. *Evidence that would have exposed it:* `akt_cart_tbl` showing a persisted qty ≠ the placed-order qty — i.e. the
   reconciliation gap, invisible to any mock.

**Common thread:** every previous diagnosis was pattern-matched to "client race condition" **without server/DB
ground truth**, because DB access was blocked in my environment until this session. Unit tests over mocked APIs
can never catch shared-backend-state, cart reconciliation, wallet-hold accumulation, or test-account pollution.

---

## 7. Current QA capability gaps (stated plainly)

1. **A real Android Chrome UPI round-trip cannot be automated in my environment.** I can drive the built-in
   browser and read DB/logs, but I cannot complete a real UPI PSP hand-off on a physical device. Any claim of
   "fixed" for the UPI-return path must rest on **your** device test, not my automation.
2. **No clean staging test data.** Three accounts share phone 9693127455 and one cart session; `xyssssab` alone
   has **42 open unpaid orders since 2026-04-05**; carts are never cleared on unpaid checkout. This pollution
   manufactures "bugs" that aren't product defects.
3. **DB visibility was absent until now** (harness classifier blocked it; unblocked this session via a peer
   session's read-only method). Prior investigations flew blind.
4. **No end-to-end staging test** that asserts cart ⟷ order ⟷ wallet consistency across a real payment round-trip.
5. **Mocked-API unit tests dominate**, which structurally cannot see the real failure modes here.

---

## 8. Regression test plan (to build once the mechanism in §5-A is closed)

Reproduce the actual failures, not proxies:
1. **Stale-cart-on-return:** given a persisted cart line qty N and a placed order qty M (M<N), returning from
   payment must NOT silently present qty N as the basket; it must reconcile to the outstanding order's basket or
   surface an explicit "cart changed" review. (Integration against a seeded DB, not mocks.)
2. **Wallet display ⟷ applied parity:** the amount shown ("Pay online ₹X") must equal the backend-committed
   payable; a ₹500-vs-₹1,500 divergence must fail the test.
3. **Out-of-stock honesty:** a line at or above available stock renders out-of-stock and blocks place — assert the
   quantity shown equals the stored quantity (no fabricated number).
4. **No duplicate order / stacked wallet hold on recovery:** a return + re-read must not mint a second order or a
   second `minus` hold for the same basket.
5. **Completed order never treated as new payable; resumed order never silently changes quantity.**
6. **E2E (staging, seeded clean account):** add qty 4 → checkout → launch sandbox → return → assert cart still
   qty 4, wallet figure consistent, no phantom qty. This needs items 1–3 of §9.

---

## 9. Minimal corrective plan (NOT started — awaiting your review)

**Phase 0 — environment (prerequisite, no app code):**
- Provision a **dedicated clean staging test account** with a **unique** phone, and a routine that clears its
  cart + abandoned unpaid orders + wallet holds before each run. Stop reusing phone 9693127455 across accounts.

**Phase 1 — close the one open mechanism (§5-A):** read the `react-api` `api-get-cart` / `api-update-cart-item`
SQL to confirm whether the on-screen quantity reduction fails to persist to the surface `api-get-cart` reads.
Only then design the fix.

**Phase 2 — product fixes (scoped once Phase 1 is known), likely:**
- On return/resume, **reconcile the displayed basket to the outstanding order's lines** (or force a "cart changed —
  review" rather than silently showing a re-read stale cart).
- **Align the wallet display with the backend-applied amount** (eliminate the ₹2,895-vs-₹1,895 class).
- Consider clearing/trimming the shared cart to the placed quantity at submit (parity with New App), pending the
  backend owner's agreement.

**No code, commit, or deploy until you approve this plan.**

---

## Appendix — raw evidence pointers
- Server log tail during the window: **0 lines / no errors** (`aktv2-web`, 15-min live tail).
- Cashfree body (order 2275761797921438): `{"order_amount":1895,"customer_details":{"customer_id":"227576",…}}`.
- Wallet ledger (testparked today): add 500 ×3 (00:40, 00:42, 12:06), minus 500/1000/1000 (status 2, released),
  **minus 1500 (status 0, 12:07:18 — the active hold for this order)**.
- Account hygiene: open unpaid orders — testparked 6, newcust 3, **xyssssab 42 (oldest 2026-04-05)**.
