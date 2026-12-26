# Unified Checkout — state-restoration failure: root cause + field-by-field evidence

**Reference recording:** `WhatsApp Video 2026-12-24 at 00.47.44.mp4` (92s). Order in the clip: **2275761798053205**, ref `web1-my0igcwa-e54bc000e3`, account `testparked@gmail.com`, staging `v2.mrtechnobaba.co.in` (sha-c6ed3f5).
**Status:** Investigation only — no code changed. Awaiting owner review before any fix.

---

## 1. Exact root cause (two defects)

**DEFECT A — PRIMARY: selection restore is coupled to order *resumability*, so a terminal return wipes every selection.**

On entry the checkout restores the customer's selections **only** from `GET /api/checkout/outstanding`. That route is gated on a **non-terminal** order ([outstanding/route.ts:36](../../app/api/checkout/outstanding/route.ts)):

```
if (!id || !id.orderId || id.terminal === true) return { data: null };  // terminal → restore nothing
```

In the clip the customer returned from Cashfree without completing payment, the return path sent `RECONCILE`, the backend **terminated the gateway order**, and `/api/checkout/dropped` then flagged the identity cookie `terminal: true` ([dropped/route.ts:50](../../app/api/checkout/dropped/route.ts) → [checkout-identity.ts:277](../../lib/checkout-identity.ts) `markIdentityTerminal`). The page rendered **"Order closed"** (`TERMINATED` → [page.tsx:775](../../app/checkout/page.tsx) → `TerminalScreen`).

On re-entry, `/outstanding` returns `null` (identity is terminal) → the client's `resolveEntrySelection` falls back to the **default address + null courier** ([page.tsx:190](../../app/checkout/page.tsx)), and GST/agent/wallet are applied **only** when a selection was restored ([page.tsx:199-205](../../app/checkout/page.tsx)). Net: delivery address → default, courier → "Not selected", agent → "Not selected", GST → empty, wallet → unchecked.

**Why the coupon survives:** the coupon is **not** a client selection restored from the identity — it is reserved **server-side on the cart** and re-read by `/api/checkout/summary` from the live cart. The cart is untouched by an unpaid order, so the coupon is simply still there. Everything else is a client UI selection that depends on the (now-null) `/outstanding` restore.

> The restore itself works correctly on a **non-terminal** Back (address/courier/agent/GST/wallet all come back). The failure is specifically the **terminal** path — which is exactly the recorded scenario. The bug is conceptual: "this *order* can't be resumed" was conflated with "discard the customer's *selections*." Selections are still-valid customer choices and should repopulate a fresh order.

**DEFECT B — SECONDARY: the separate billing/second address is never persisted at all.**

`billing_address_id` is read in the place route and used for the invoice, but it is **deliberately excluded from the identity** ([place/route.ts:70-74](../../app/api/checkout/place/route.ts): *"Billing … never enters … the order identity"*) and `/outstanding` never returns it. So billing/second-address reverts to **"Same as delivery address"** on **every** return — terminal or not.

---

## 2. Field-by-field evidence (A before · B after · C identity cookie · D backend order)

| Field | A — before Cashfree (video) | B — after return (video) | C — persisted in identity? | D — backend order 2275761798053205 |
|---|---|---|---|---|
| **Delivery address** | Chaitanya Bharti, **KARNATAKA 560087** (non-default) | **Raul, Delhi 110001 (default)** — reverted | ✅ `addressId` (record-only) | order carries the submitted address |
| **Separate / billing address** | "Different from delivery address" set | **"Same as delivery address"** — lost | ❌ **never persisted** (Defect B) | `billing` sent to invoice only |
| **Delivery option (courier)** | selected (order shipped via **Borzo**) | **"Not selected"** | ✅ `shippingId` (record-only) | `courior_name = Borzo Shipping Service`, `shipping = 99.00` |
| **Agent / caller** | selected | **"Not selected"** | ✅ `agentId` (record-only) | **`agent_id = 33`** |
| **GST invoice** | (n/a in clip) | empty | ✅ `gstCompany`/`gstNumber` | — |
| **Wallet** | checked (₹4,500 applied) | **unchecked** | ✅ `wallet` + `walletAmount` | `order_value 6493` − `payable 1993` = **₹4,500 wallet** |
| **Coupon** | **D6REMOVE −₹100** | **still applied** ✅ | n/a (server cart, not identity) | `used_coupon` on cart |
| **Order status** | ACTIVE (just placed) | UI: **"Order closed"** | `terminal:true` flagged on cookie | stored `cashfree_order_status = ACTIVE` (creation snapshot), `order_status=0`, `is_check_payment_status=0`; gateway order (`cf_order_id 1489342010754728448`) terminated via the return-path RECONCILE |

**Key corroboration:** capture **D** proves every selection *was* submitted and is recoverable — `agent_id=33`, Borzo courier, ₹4,500 wallet, 4 line items (`order_value 6493`). None of that is a data-loss problem; it is a **restore-gating** problem on the client/BFF.

---

## 3. Why some fields survive and others disappear

| Survives | Disappears |
|---|---|
| **Coupon** — lives on the server-side **cart**, re-read by `/summary`; independent of the identity restore. | **Address, courier, agent, GST, wallet** — client UI selections restored **only** via `/outstanding`, which returns `null` for a terminal identity. |
| | **Billing/second address** — never persisted anywhere (Defect B), so lost on every return. |

The dividing line is exactly **"server-side cart state" vs "client selection restored from the (now-terminal) identity."**

---

## 4. The reversion mechanism, step by step (recording)

1. **00:02–00:11** — customer selects Karnataka 560087 delivery, a different billing address, agent, wallet (₹4,500), coupon D6REMOVE. Payable ₹1,993.
2. **00:44** — Cashfree sheet, ₹1,993.
3. Customer leaves without completing → return path polls status (ACTIVE/UNKNOWN) → sends **RECONCILE** → backend terminates the gateway order → `/dropped` flags identity **terminal**.
4. **00:59** — **"Order closed"** (`TerminalScreen`, Order 2275761798053205).
5. **01:19** — re-enter checkout → `/outstanding` returns `null` (terminal) → **default address, no courier, no agent, unchecked wallet**; coupon still applied.

---

## 5. Required fix direction (for review — NOT yet implemented)

Decouple **selection restoration** from **order resumability**, V2 frontend/BFF only, no shared/PHP/DB/payment-lifecycle changes:

1. **Restore selections even when the prior order is terminal.** Return the record-only selection (address, courier, agent, GST, wallet-intent) from the identity to the UI **regardless of `terminal`**, while continuing to mint a **fresh `client_order_ref`** for the new order (terminal orders are never resumed — that protection stays). Candidate: a terminal-tolerant selection read (or let `/outstanding` return selection facts with a `resumable:false` flag the page uses only to repopulate the form, never to reuse the dead order).
2. **Persist `billingAddressId`** in the identity (record-only, exactly like `addressId`/`agentId` — never in the hashed key) and return it from the selection read; restore the billing section on entry.
3. **Keep all money/lifecycle protections** unchanged: fresh ref on terminal, amount-moved guard, wallet hold/settlement, coupon reservation, idempotency, the 9fb154d paid→fresh release.
4. Reproduce on **desktop + mobile**; PASS only when **every** applicable field (A) matches (B) after return.

---

## 6. Open item to confirm during the fix

The stored `akt_checkout_tbl.cashfree_order_status` is the **creation snapshot** (ACTIVE) and is not updated when the gateway order is terminated — so DB status alone is misleading. The authoritative live status is `api-cashfree-payment-status`. The fix's reproduction must capture the **live** gateway verdict at return time (not the stored column) to classify each run as terminal vs non-terminal.
