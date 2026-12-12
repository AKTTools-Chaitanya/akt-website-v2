# D1 + D2 — Payment-Integrity Investigation & Implementation Proposal (NO CODE CHANGED)

**Date:** 2026-12-11 · **Scope:** investigation + proposal only. **No source changed, no commit, no PR, no deploy, no prod, no customer-data mutation.**
**Reference of truth:** New App (`/Users/chaitanya/Developer/AKT/nextGenApp`) + its tests. Backend (`react-api`) is sole authority for PAID/terminal and wallet/coupon lifecycle.
**Confidence:** every claim below is tagged **[CONFIRMED]** (read in code, file:line) or **[UNCERTAIN/backend]** (decided by PHP, not visible in either client).

> ## Important correction to the earlier parity sweep
> This deeper trace **revises the root cause** of both D1 and D2 that the full sweep reported. The earlier sweep said *"V2 latches EXPIRED where the New App does not"* and *"V2 re-mints the ref on total change, a divergence."* **Both are inaccurate as stated** — verified against the New App consumer code:
> - The New App **also** calls `markIdentityTerminal` on EXPIRED (`CheckoutContext.tsx:2121`, `if (r.gatewayTerminal || r.gatewayUnpayable)`), and its `basketKey` **also** includes the grand total (`checkoutIdentity.ts:252`). Those are **parity**, not divergences.
> - The real divergences are two **mechanisms V2 never ported**: **AKT-LATEPAID** (a terminal-flag-ignoring late-payment re-read) and **AKT-BASKETTERM** (retire the outgoing order before minting a fresh ref).
> This is exactly the trap the owner warned about: *"Do not assume that simply removing EXPIRED from a terminal condition is sufficient."* It is not — the fix is **additive**, not a one-line condition edit.

---

## 1. New App vs V2 — source comparison

### D1 — EXPIRED / late-paid

| Aspect | New App (truth) | V2 | Same? |
|--------|-----------------|----|-------|
| Gateway→outcome for EXPIRED | `{outcome:'failed', gatewayUnpayable:true}` — `services/checkout.ts:256-258` | `classifyOrderOutcome` → `'EXPIRED'`; route `terminal=TERMINATED‖EXPIRED` — `payment-flow.ts:41`, `payment/status/route.ts:41` | behaviourally diff |
| Marks identity terminal on EXPIRED | **YES** — `CheckoutContext.tsx:2121` (`gatewayTerminal‖gatewayUnpayable`) | **YES** — `payment/status/route.ts:49` (`markIdentityTerminal` on terminal) | **SAME (parity)** |
| Meaning of the terminal flag | "stop offering THIS order" only, **not** "permanently dead" — `CC:2100-2120` | treated as a hard end: stops the poll + no reconcile — `payment-flow.ts:48,59` | **DIFFERENT** |
| Late EXPIRED→PAID detection | **AKT-LATEPAID `checkOutstandingPaid()`** — event-driven one-shot reads on screen-entry/foreground/hand-back, **ignores the terminal flag**, acts only on PAID, deduped 10s — `CC:2232-2285`, triggers `CC:2411-2459` | **NONE.** `pollOrderOutcome` is a one-shot bounded 15s poll; `isResolved(EXPIRED)=true` stops it immediately; nothing re-reads after the window — `payment-flow.ts:193-221` | **MISSING in V2** |
| Poll cadence while pending | `VERIFY_DELAYS=[3000,5000,8000]`, `UI_DEADLINE_MS=15000` | `VERIFY_DELAYS=[3000,5000,8000]`, `VERIFY_WINDOW_MS=15000` (ported verbatim) | SAME |
| Wallet/coupon release on EXPIRED | outcome `failed` ⇒ `resolveDropped` runs; backend releases **only** if its independent attempt re-read shows no settleable attempt (`postState==='none'`) — `SVC:242-247` | `postDropped` runs on drop; same backend endpoint | SAME (backend-owned) |
| On a late PAID | identity cleared + success shown at **committed** amount (`id.orderAmount/walletAmount`), never live basket — `CC:2267-2281` | n/a (never detected post-window) | MISSING |

**Net:** both apps latch the identity on EXPIRED and both rely on the backend to release the hold. The New App additionally **keeps reading the order after the UI window, ignoring the terminal flag**, so a late EXPIRED→PAID (Cashfree honours a pre-expiry attempt up to ~24h) is caught in-session and the customer sees success. **V2 reads the order at most 4 times inside a 15s window, stops immediately on EXPIRED, and never re-asks** → a late PAID is invisible in V2's UI.

### D2 — checkout identity / outstanding same-basket order

| Aspect | New App (truth) | V2 | Same? |
|--------|-----------------|----|-------|
| `client_order_ref` scope | per-basket, survives restart — `checkoutIdentity.ts:17-19` | per-basket, httpOnly signed cookie — `checkout-identity.ts:5-28` | SAME |
| basketKey includes grand total | **YES** `t=${grandTotal}` — `checkoutIdentity.ts:252` (so a price change re-mints, deliberately, to avoid charging yesterday's price) | **YES** `t=${serverGrandTotal}` — `checkout-identity.ts:80` | **SAME (parity)** |
| "same basket" definition | items+coupon+total+address+option+wallet+agent — `checkoutIdentity.ts:237-255` | items+coupon+total+address+shipping+wallet — `checkout-identity.ts:72-82` | SAME |
| Same-basket retry | reuse ref ⇒ backend AKT-APPIDEM returns the existing order+session — `CC:2619-2622` | reuse ref ⇒ AKT-APPIDEM — `place/route.ts:14-17` | SAME |
| **Changed basket / price drift while old order ACTIVE** | **AKT-BASKETTERM**: before minting a fresh ref, attempt to **retire the outgoing order** (`resolveDropped(outgoingOrderId,true)`), believe only the backend's `order_terminal`; **safe default** preserves the old order if unresolved — `CC:2673-2690` | `resolveIdentity` mints a fresh ref with **no retire/reconcile of the outgoing ACTIVE order** — `checkout-identity.ts:261-266` | **MISSING in V2** |
| Per-ref recovery guard | `duplicate`/`replace-allowed`/`reconcile-required` on the SAME ref — `CC:2792-2871` | `replace-allowed`/`reconcile-required` on the SAME ref — `place/route.ts:117-126` | SAME (but only fires on a reused ref) |
| Earlier order pays while later attempt exists | AKT-LATEPAID catches A's late PAID; cross-order A-paid vs B-active = backend reconcile — `CC:2267-2281` | no late-paid catch; cross-order = backend only | MISSING catch |

**Net:** the total-in-key re-mint is **parity**. The divergence is that when V2 mints a fresh ref (price drift, or the EXPIRED terminal-flag), it does **not** first retire/reconcile the outgoing ACTIVE order. The per-ref recovery guard (`reconcile-required`) **cannot** fire because the new submit carries a *different* ref the backend has never seen. So the outgoing order's wallet HOLD can be orphaned and a second order+hold stacked.

---

## 2. Confirmed root cause

- **D1 root cause [CONFIRMED]:** V2 has no **AKT-LATEPAID** equivalent. Its only verification is a one-shot 15s bounded poll that treats EXPIRED (and TERMINATED) as `isResolved` and stops; after the window nothing re-reads the stored order. A late EXPIRED→PAID is therefore never surfaced in V2's UI, and because the identity was marked terminal, the next same-basket checkout mints a fresh ref → the customer is steered into a **second order** for a basket whose first order may still settle. (The latch itself is parity; the missing re-read is the defect.)
- **D2 root cause [CONFIRMED]:** V2 has no **AKT-BASKETTERM** equivalent. `resolveIdentity` mints a fresh ref whenever the basket key changes (incl. a pure price drift) or the identity is terminal, **without retiring/reconciling the outgoing ACTIVE order**. The backend's per-ref idempotency and `reconcile-required` guard don't apply to a never-seen ref, so a second order + second wallet HOLD can be created while the first is still ACTIVE/holding.
- **D1×D2 coupling [CONFIRMED]:** EXPIRED → `markIdentityTerminal` (`payment/status/route.ts:49`) → `resolveIdentity` mints fresh (`checkout-identity.ts:261`) → with no AKT-BASKETTERM retire and no AKT-LATEPAID catch, an EXPIRED order whose attempt later settles can coexist with a brand-new second order for the same basket.

---

## 3. Interaction scenario matrix (Phase 2)

Risk columns: **Dup** = order duplication, **Wal** = wallet balance, **Cpn** = coupon consumption. "Correct V2" = target after the proposed fix.

| # | Scenario | Expected (New App) | Current V2 | Correct V2 (target) | Dup | Wal | Cpn | Regression test |
|---|----------|--------------------|-----------|---------------------|-----|-----|-----|-----------------|
| 1 | ACTIVE + unchanged basket, return | reuse ref → existing order+session (AKT-APPIDEM) | same (reuse ref) ✓ | unchanged | none | none | none | unit: resolveIdentity sameBasket reuse |
| 2 | ACTIVE + price change (same items) | re-mint ref, **but retire/reconcile old order first** (AKT-BASKETTERM) | mint fresh ref, **old order orphaned** | retire/reconcile old order, then mint | **HIGH** | **HIGH** (stacked hold) | low | integration: place with drifted total + prior ACTIVE → one live hold |
| 3 | EXPIRED + unchanged basket | latch flag; AKT-LATEPAID keeps reading; new order on next pay | latch; **no re-read**; fresh ref on next pay | latch; **late-paid re-read**; retire-before-mint | MED | MED | low | unit: late-paid reader fires on EXPIRED identity |
| 4 | EXPIRED → later PAID (pre-expiry attempt settles) | AKT-LATEPAID detects PAID, clears identity, success at committed amount | **never detected in UI**; customer may re-order | detect PAID, show success at committed amount | **HIGH** | MED | MED | integration: status flips EXPIRED→PAID while resting → success |
| 5 | TERMINATED + same-basket retry | latch; no sheet; new order on next pay (late PAID impossible) | latch; no re-read; fresh ref | unchanged (TERMINATED is correctly terminal) | none | none | none | unit: TERMINATED stays terminal, no sheet |
| 6 | Payment pending, customer returns to checkout | resume same order+session (Continue) | resume via in-session sessionId / same-basket re-entry | unchanged + late-paid reader as backstop | none | none | none | e2e: resume pending order |
| 7 | Earlier order paid while a later attempt exists | A's PAID authoritative; `refuse:backend-paid` sticks; cross-order = backend reconcile | no late-paid catch for A; cross-order = backend only | late-paid reader catches A before B is placed | **HIGH** | MED | MED | integration: A PAID + B ACTIVE → A success surfaced |
| 8 | Wallet HOLD present during retry | reuse order → same single hold | reuse (same ref) ✓; **but fresh ref on drift → 2nd hold** | retire old → single hold | MED | **HIGH** | low | integration: drift retry → exactly one hold |
| 9 | Coupon reserved during retry | reuse order → single reservation; release on retire | reuse ✓; fresh ref → **2nd reservation risk** | retire old → single reservation | low | low | **MED** | integration: drift retry → one coupon reservation |
| 10 | Same basket, changed coupon or delivery charge | re-key → re-mint (legitimate change) + retire old | re-mint (no retire) | re-mint + retire old | MED | MED | MED | unit: coupon/shipping change re-keys; integration: old retired |

**[UNCERTAIN/backend]** for #4/#7/#8/#9: whether the backend actually releases the old hold / avoids a second reservation on a *fresh* ref depends on `Product.php::submitcheckout_post()` and `akt_app_wallet_release_decision()`. The client fixes reduce the window and ask the backend to reconcile, but the backend owns the final release — this must be validated by sandbox E2E + a DB read, not asserted.

---

## 4. Proposed minimal fix (additive; preserves all contracts)

**D1 — port AKT-LATEPAID (the late-payment re-read):**
- Add an event-driven reader that issues **one** `/api/payment/status?order_id=<stored identity.orderId>` read, **ignoring** the identity terminal flag, acting **only on PAID**, deduped by a 10s window + an in-flight latch. Fire it on: checkout page mount, `visibilitychange`→visible / window `focus`, and after the processing window elapses. On PAID: clear the identity and show success at the **committed** amount (`identity.orderAmount` / `walletAmount` already persisted — `checkout-identity.ts:46-49`), never the live basket.
- This is **read-only and backend-authoritative** — it never opens a sheet, never asserts PAID from a client signal, never changes wallet/coupon lifecycle. It does **not** require removing EXPIRED from `isResolved` or un-latching the identity (both stay as New-App parity). *(Optional, smaller-value: also let the in-window poll keep reading EXPIRED instead of stopping — but the resting-screen reader is the load-bearing fix.)*

**D2 — port AKT-BASKETTERM (retire-before-mint):**
- In the place route, before submitting under a **freshly-minted** ref (`sameBasket===false`) when a prior stored identity carried a **non-terminal `orderId`**: first `POST`-reconcile that outgoing order (`dropTransaction(..., RECONCILE)`), trusting **only** the backend's `terminal`/`released` answer. Only mint+place the new order after the backend confirms the old one retired; if the backend will **not** confirm terminal (refused/unresolved/unreachable), follow the New App's **safe default** — do not silently stack: either preserve+surface "a previous order needs review" (a `reconcile_required`-style stop) or proceed only once the backend has released, per product decision.
- Preserves legitimate changed-basket behaviour (a genuine item/coupon change still re-keys and creates a new order) and same-basket retry (idempotent reuse unchanged). It never reuses an old ref for a different basket.

**Explicitly NOT changed:** backend PAID/terminal authority; wallet HOLD/SETTLED/RELEASED rules; coupon reservation/consumption; the signed-identity ownership gate; the per-ref idempotency/recovery guards; no new backend endpoint or contract.

---

## 5. Files that would change (and why)

| File | Change | Why |
|------|--------|-----|
| `lib/late-paid.ts` *(new)* | pure dedupe/latch helper (mirror `makeDropGuard`) + a `checkOutstandingPaid(orderId, read, now)` core | testable without React/DOM; mirrors New App `latePaidBusy`/`latePaidAsked`/`LATE_PAID_DEDUPE_MS` |
| `app/checkout/page.tsx` | wire the reader to mount + `visibilitychange`/`focus` + post-window; on PAID clear identity (server action) + show success at committed amount | the New App's screen-entry/foreground/hand-back triggers (`CC:2411-2459`) |
| `app/api/checkout/status-latepaid` *(new, or reuse `/api/payment/status`)* | a read that returns PAID + the committed amount for the stored identity, ignoring terminal | V2's status route already ownership-gates; may need to also return `identity.orderAmount/walletAmount` for the receipt |
| `lib/payment-flow.ts` | *(optional)* stop treating EXPIRED as poll-terminating; keep TERMINATED/PAID resolved | let the in-window poll also catch a fast EXPIRED→PAID |
| `app/api/checkout/place/route.ts` | retire-before-mint: when `resolveIdentity` returns `sameBasket:false` and a prior non-terminal `orderId` exists, reconcile it before submit | AKT-BASKETTERM (`CC:2673-2690`) |
| `lib/checkout-identity.ts` | expose the **prior** identity's `orderId`/`terminal` to the place route before it is overwritten (small accessor) | the place route needs the outgoing order id to retire it |

*(No change to `payment/status/route.ts`'s terminal latch or `checkout-identity.ts`'s basketKey — both are New-App parity.)*

---

## 6. Regression test plan (Phase 4)

**Unit (vitest — real logic, no gateway):** resolveIdentity sameBasket reuse (#1); re-key on coupon/shipping/price change (#10); late-paid dedupe + fire-once + acts-only-on-PAID + ignores-terminal (#3); committed-amount selection for the success receipt; TERMINATED stays terminal (#5). *These prove logic, NOT a live journey.*

**Integration (route handlers w/ a faked upstream — still a mock, labelled as such):** place with a drifted total + a prior ACTIVE identity → retire called once, one submit (#2/#8); fresh-ref path requires a prior-order reconcile before submit; `reconcile-required` stop still honoured; late-paid status route returns committed amount on PAID (#4/#7). **A passing integration test here is NOT evidence the backend actually released a hold.**

**Cashfree sandbox E2E (the only real evidence):** see §7.

---

## 7. Cashfree sandbox validation plan

Real sandbox on a device/emulator (web pane or app), with a **read-only DB/admin check** of `akt_wallet_tbl` holds + order rows after each:
1. **EXPIRED→PAID:** start a payment, let the order expire with the attempt in-flight, complete it within TTL → confirm the backend flips EXPIRED→PAID **and** V2's late-paid reader surfaces success at the committed amount on return/foreground. *(Staging has no webhooks — this needs the sandbox + the backend's own re-read.)*
2. **Price drift retry:** place order A (wallet partial) → leave ACTIVE → change price → place again → confirm **exactly one** wallet HOLD and one payable order (DB), retire of A observed.
3. **TERMINATED:** confirm it stays terminal, no sheet, hold released.
4. **Duplicate wallet HOLD / coupon reservation:** DB check after #2 that there is no second hold or second reservation.
5. **No false PAID:** confirm no path shows PAID without a backend PAID.

**Do not** report any of #1–#4 as validated from a unit/integration mock — only from the sandbox + DB.

---

## 8. Remaining risks & blocked scenarios

- **[BLOCKED on staging]** every item in §7 — staging runs no Cashfree webhooks and a flat courier; EXPIRED→PAID, hold release, and cross-order reconciliation cannot be exercised here. Device sandbox + DB read required.
- **[UNCERTAIN/backend]** whether a *fresh* ref already causes a second backend hold, or whether `submitcheckout_post()` has its own per-customer outstanding-order guard — determines how severe D2 is in production. Must be confirmed by DB, not assumed.
- **Risk of the D1 fix:** a late-paid reader that fires too eagerly could spam `payment/status`; mitigated by the dedupe window + in-flight latch (ported from the New App). It is read-only and cannot create a duplicate attempt (never opens a sheet).
- **Risk of the D2 fix:** retiring the outgoing order uses RECONCILE (asserts nothing; backend releases only on its independent re-read), so it cannot prematurely release a still-settleable attempt. The safe-default (preserve old order when the backend won't confirm terminal) must be chosen deliberately to avoid silently stacking.
- **Scope note:** these are **V2-only client changes**. No backend lifecycle or API contract change is proposed; if the investigation of the `[UNCERTAIN/backend]` points shows the backend lacks a per-customer outstanding guard, that is a **separate** backend task needing its own approval.

**No code changed. Awaiting explicit approval before implementing.**
