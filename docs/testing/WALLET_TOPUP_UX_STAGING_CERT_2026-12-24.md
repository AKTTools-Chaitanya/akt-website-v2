# Wallet Top-up UX Fix — Staging Certification

**Feature:** AKT-TOPUPUX — recover an in-flight top-up and confirm it with an Order-Placed-style success popup
**Status:** ✅ Certified on staging. Not merged, not on production. Awaiting owner review.
**Date:** 2026-12-24

---

## 1. Build & deploy

| Item | Value |
|---|---|
| Commit | `c6ed3f5` — `feat(wallet): AKT-TOPUPUX -- recover an in-flight top-up and confirm it with an Order-Placed-style popup` |
| Image | `ghcr.io/akttools-chaitanya/akt-website-v2:sha-c6ed3f5` |
| Environment | **STAGING only** — `v2.mrtechnobaba.co.in` (container-scoped swap of `web`; `aktv2-meili` + `ai-gateway` untouched) |
| Payments | **Cashfree SANDBOX** only (published test card `4706 1312 1121 2123`) |
| Typecheck | `tsc --noEmit` → clean (exit 0) |
| Unit/DOM tests | `vitest run wallet` → **39 passed** (wallet-api 13, wallet-domain 19, WalletScreen.dom 7) |

**Scope honoured:** V2 frontend/BFF only. No production deploy, no `main` merge, no New App changes, no shared PHP / payment-lifecycle / DB schema changes, no new endpoint, no manual balance edits.

---

## 2. What was changed (recap)

- **Recovery:** on (re)mount, `findResumableTopup()` reads the in-flight top-up already present in `/api/wallet/history` (status=0 pending `add` row) and shows a clear **PENDING** state — amount, reference, "not yet available to spend" — then polls bounded (`pollTopup`, 15s window / 2s interval).
- **Success popup:** `WalletRechargeSuccess` (Order-Placed/`CouponWin` style modal) fires **only** on a backend-confirmed `PAID` (`classifyTopupState` → `paid`), never on SDK/redirect success alone. OK dismisses and shows the refreshed balance.
- **Guard:** module-level `localStorage` acknowledgement (`akt_wallet_topup_seen`, cap 20) prevents a settled top-up from re-popping; pending rows are never falsely acknowledged; new top-ups are not suppressed.
- **Money math unchanged:** spendable balance stays `getCustomerWallet` (status=1) wrapped hold-aware; pending credit excluded; idempotency/holds/settlement preserved.

---

## 3. Test environment

- Account: phone `9693127455` / OTP `123456` → `testparked@gmail.com` (synthetic staging test account).
- **Browser:** in-app browser at **375 px mobile emulation** (the S23 / new device was offline during this run — see Limitations). The Cashfree sandbox payment step was completed by the owner in the pane (the bank-OTP step opens a popup that only a real human click can open; automation cannot).

---

## 4. Scenarios & results

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | ₹500 and ₹2,000 top-ups (sandbox) | ✅ Both settled | Ledger ids 16395/16396/16398 (₹500), 16397 (₹2,000), all `PAID` |
| 2 | Pending state during delayed verification | ✅ Shows amount + reference + "not available to spend" | `pending.jpg` |
| 3 | Success popup only after backend settlement | ✅ Green "Wallet Recharge Successful!" on `PAID` only | `success-popup.jpg` |
| 4 | OK dismisses popup → refreshed balance | ✅ OK → ₹4,000 shown | `refreshed-balance.jpg` |
| 5 | Refresh browser while pending → recovery | ✅ Pending recovered after reload | `pending.jpg` / `recovery-after-reload.jpg` |
| 6 | Navigate away & return while pending | ✅ Pending recovered after Home→back | confirmed (DOM) |
| 7 | Failed payment | ⚠️ Not run live (sandbox failure path needs owner-selected failure). Covered by `classifyTopupState` unit test (terminal non-PAID → `failed`) **and** proven behaviour: "Check again" on an **ACTIVE/unpaid** order keeps it **pending**, never false-settles |
| 8 | Duplicate verification / callback | ✅ No double credit — **zero duplicate `transaction_id`** across all paid orders despite repeated "Check again"; duplicate-popup guard unit-tested |
| 9 | Multiple pending top-ups | ✅ Two pending rows (₹2,000 + ₹500) tracked **independently**; recovery targets the newest; amounts never combined | `recovery-after-reload.jpg` |
| 10 | Holds vs available balance | ✅ Available = settled_credit − settled_debit − holds; **pending_credit ₹2,500 excluded** from spendable |  ledger §6 |

**localStorage guard checks:**
- Settled top-up does **not** re-pop after reload (acknowledged on OK). ✅ `guard-no-repop.jpg`
- Pending top-up **not** falsely acknowledged (still shows pending after reload). ✅
- New top-up **not** suppressed by an earlier guard (4 successive settlements each popped). ✅

---

## 5. Live sandbox transactions (this run)

Four real Cashfree **sandbox** card payments, each credited exactly once:

| Order id | Amount | Gateway | Result |
|---|---|---|---|
| 16395 | ₹500 | PAID | settled, balance 500→1,000 |
| 16396 | ₹500 | PAID | settled, balance 1,000→1,500 |
| 16397 | ₹2,000 | PAID | settled, balance 1,500→3,500 |
| 16398 | ₹500 | PAID | **settled + success popup captured**, 3,500→4,000 |
| 16393 | ₹500 | ACTIVE | abandoned test → correctly shown Pending, excluded from spendable |
| 16394 | ₹2,000 | ACTIVE | abandoned test → correctly shown Pending, excluded from spendable |

---

## 6. Ledger / API evidence (read-only, `akt_wallet_tbl`, testparked@gmail.com)

```
settled_credit  settled_debit  holds  pending_credit
     8500            4500         0        2500
```

- **Available = 8500 − 4500 − 0 = ₹4,000** → matches UI exactly.
- **pending_credit ₹2,500 excluded** from spendable (financial safety: pending never shown as spendable).
- **Idempotency:** `GROUP BY transaction_id HAVING COUNT(*)>1` → **empty** (no Cashfree order credited twice).

---

## 7. Limitations / follow-ups

1. **Mobile emulation, not a real device.** All UI evidence is the in-app browser at 375 px. The S23 and the replacement device were offline (ADB pairing failed). **Repeat the critical flows (pending → success popup → refreshed balance, and recovery after reload) on the physical device once it reconnects.**
2. **Failed-payment path** not exercised with a live sandbox *failure* (owner completed only successful payments). Behaviour is covered by unit tests and by the verified "ACTIVE stays pending, never false-settles" safety check; a live sandbox decline is the one remaining gap to close on-device.
3. **Two abandoned ACTIVE test top-ups** (16393, 16394) remain pending on the test account; they are correctly excluded from spendable balance and will age out via the normal backend sweep. No action needed.

---

## 8. Verdict

The reported customer problem — top-up succeeds but the Wallet shows ₹0/stale with no indication the credit is pending — is resolved on staging:
- An in-flight top-up now shows a clear **Pending** state (amount + reference) and recovers across reload and navigate-away.
- Settlement produces an **Order-Placed-style success popup** (backend-confirmed only), and OK reveals the refreshed balance.
- Pending money is never spendable; no duplicate credits; holds/settlement/idempotency preserved.

**Stopping here for owner review. No production deploy, no `main` merge.**
