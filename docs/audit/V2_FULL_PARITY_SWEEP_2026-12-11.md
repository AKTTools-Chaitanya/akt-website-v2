# New App vs Website V2 — Full Parity Sweep (Audit-Only)

**Date:** 2026-12-11 · **Build:** `main` @ `b048e3b` (local dev server → **staging** backend `mrtechnobaba.co.in`, Cashfree **sandbox**), signed in as satendra (207484).
**Reference of truth:** New App (`/Users/chaitanya/Developer/AKT/nextGenApp`, `src/features/checkout/`) + its tests + the shared `react-api` production backend.
**Method (independent layers):** (1) source comparison vs New App, (2) New App tests as reference, (3) V2 unit/DOM tests, (4) real browser testing on staging, (5) actual staging API request/response capture, (6) one live Cashfree **sandbox** order, (7) no DB access (see Blocked).
**Boundaries honoured:** audit only — **no fixes made, nothing committed/pushed/merged/deployed, no prod, no backend contract change.** One TERMINATED sandbox test order was created (consistent with the account's existing test orders); customer cart and addresses were restored.

> Method note for the owner: prior passes over-reported PASS. This sweep treats agent/code claims as **leads** and verifies the important ones live or by reading the code directly. One agent claim (guest-cart merge "not implemented") was **falsified by live testing** — see WS1. A test is PASS only where the behaviour was actually observed; everything else is BLOCKED.

---

## 1. Executive summary

V2 is architecturally sound on the thing that matters most: **it reuses the New App's exact `react-api` production endpoints** across the whole journey (auth, cart, address, delivery, summary, coupon, wallet, place, payment-status, dropped, order, wishlist), with the **backend as the sole authority** for every rupee, stock decision, coupon reservation/consumption, and the wallet HOLD/SETTLED/RELEASED lifecycle. No client-asserted PAID, no legacy `storefront_v2` calls. Live testing confirmed backend-authoritative totals, correct stock caps, working guest-cart merge, correct courier recalculation, and an honest payment-cancel path (order → TERMINATED, no false success).

**But the owner's instinct is right** — there are real defects, and the most serious is a payment-integrity divergence a unit test would never catch:

- **D1 (HIGH):** V2 latches **EXPIRED** orders as terminal and stops polling; the New App *deliberately* does the opposite so a late **EXPIRED→PAID** settlement is still caught. This can produce a **double order / orphaned paid order / missed late payment**. V2's own code comment calls this "New-App parity" — it is not.
- **D4 (MEDIUM, live-confirmed):** a **selectable, serviceable address** (CG 494776, showed Borzo ₹99) is **rejected at Place Order** with a generic "Customer selected address is not valid" — a confusing late failure.
- **D5 (MEDIUM):** the **wishlist header icon** placement is inverted vs the New App and **absent entirely on desktop** (the reported symptom).

**Release recommendation:** **NOT ready for production** until D1 is resolved (or explicitly accepted with the sweeper as the backstop) and D3/D4/D5 are triaged. Staging-wise the happy paths are solid. Several lifecycle transitions remain **BLOCKED** on staging (no Cashfree webhooks) and need a device sandbox E2E before any production sign-off.

---

## 2. Cart / checkout / payment / wallet / coupon test matrix

Legend: **PASS** = observed; **BLOCKED** = not executable here; evidence in parentheses.

### WS1 — Cart
| ID | Test | Expected (New App) | Actual (V2) | Result |
|----|------|--------------------|-------------|--------|
| C1 | Add to cart (guest PDP) | item added server-side | `POST /api/cart/items`, pid 27 added, count 1 | PASS |
| C2 | Remove | line removed | `DELETE /api/cart/items/27 → 200`, gone | PASS |
| C3 | Increase/decrease qty | server recomputes totals | `PATCH /api/cart/items/12738`; qty 2 → line ₹178, totals from backend; decrease restores | PASS |
| C4 | Totals consistency after qty change | Items − coupon = Total | ₹17,174 − ₹100 = ₹17,074 (backend `totals`) | PASS |
| C5 | Insufficient / low stock | cannot exceed stock | "Only 1 left": **Increase disabled** at qty=1 | PASS (but see D8) |
| C6 | Out-of-stock memory | stale-index refusal remembered | `stock-truth.ts` + rejected-refusal handling (code) | PASS (code) |
| C7 | Price change / stale cart | review stop on drift | summary `changed`/`reasons` + place 409 — **but blind to unit-price drift** | FAIL → **D3** |
| C8 | Persistence after refresh | server-backed | device_id cookie cart; fresh fetch returns same | PASS |
| C9 | **Guest-cart merge on login** | server relabels guest rows | guest {27} + server {12738,12455,12636} → **4 items after login** | **PASS** (falsifies the "not implemented" code comment) |
| C10 | Duplicate add/update | idempotent / serialised | one call per action; global serial queue (code) | PASS |
| C11 | Qty-control MOQ model | step by jump, server ceiling | ±1 step; client stock/max ceiling; QuickAdd first-add=1 | DIVERGE → **D8** |

### WS2 — Checkout
| ID | Test | Expected | Actual | Result |
|----|------|----------|--------|--------|
| K1 | Address selection / default | default auto-selected; one Default badge | UP default selected; single Default badge (P1-12) | PASS |
| K2 | Courier serviceability + charge | server charge | Borzo ₹99 from `api-show-courier-charges` | PASS |
| K3 | Delivery charge in total | Total = goods − coupon + ship | ₹17,085 − 100 + 99 = ₹17,084 | PASS |
| K4 | **Address change after courier** | courier resets + recalc | switching to CG **reset courier** → "—", Total ₹16,985, re-gated | PASS |
| K5 | Coupon apply/remove | backend reserves | D2MINHIGH −₹100 applied; REMOVE present; basis = pre-coupon taxable+gst (code) | PASS |
| K6 | Wallet partial | applied=min(bal,total) | ₹1,000 applied → "Pay online now" ₹16,084 | PASS |
| K7 | Wallet full cover | headline ₹0 | unit test (P1-07) | PASS (unit) / BLOCKED live |
| K8 | Final amount vs backend summary | UI == summary | summary `grand 1708400`, wallet-on `online 1608400` — matches UI | PASS |
| K9 | **Place to serviceable CG address** | order created | **502 "Customer selected address is not valid"** | FAIL → **D4** |
| K10 | Place to UP address | order created + Cashfree launches | `place → 200`, order `2074841796997319` ACTIVE, Cashfree sheet ₹17,084 | PASS |
| K11 | Duplicate-click protection | one order per submit | one `place` call per click; button shows "Confirming…"; backend ref idempotency (code) | PARTIAL (no rapid double-click executed) |

### WS3 — Payment (Cashfree sandbox)
| ID | Test | Expected | Actual | Result |
|----|------|----------|--------|--------|
| P1 | Place → order birth state | ACTIVE/pending, no PAID claim | `{order_status not returned as paid; status:"ACTIVE", pending:true}` | PASS |
| P2 | User cancel / Close sheet | order unpaid; no false success | closed sheet → "Confirming your payment…" → **"Order closed"**; polled `payment/status` ×5; `dropped → 200` | PASS |
| P3 | Backend authority on terminal | V2 reads, never asserts | status returned **TERMINATED** (backend); V2 rendered it; `dropped {released:false, reason:"terminated-no-hold"}` | PASS |
| P4 | Success payment | PAID only via backend poll | code + New-App parity | PASS (code) / BLOCKED live |
| P5 | Payment failure / decline | not shown as success | V2 never asserts FAILED; declined-ACTIVE → "processing"/resumable | DIVERGE → **D7** |
| P6 | Retry after failure/closure | resume same order | in-session sessionId or same-basket re-entry; **not from My Orders** | By-design gap → **D12** |
| P7 | Late payment success | backend reconciles | **EXPIRED latched → not caught in V2** | FAIL → **D1**; late-webhook BLOCKED live |
| P8 | Refresh/navigate during payment | re-reads status | focus/visibility recheck while `pay` live (code) | PASS (code) |
| P9 | Duplicate payment attempts | one order | backend ref idempotency; **ref re-mints on price change** | Risk → **D2** |

### WS4 — Wallet & coupon reconciliation
| ID | Test | Expected | Actual | Result |
|----|------|----------|--------|--------|
| W1 | HOLD on order creation | backend holds | wallet history shows held orders "₹1,000 · Not charged" | PASS (observed) |
| W2 | SETTLE only on PAID | backend settles | status 1 → "Successful"; never client-set (code) | PASS (code) / BLOCKED live |
| W3 | RELEASE only on terminal/expiry | backend releases | `dropped` surfaces `released` from backend only | PASS (code) |
| W4 | Prompt release on terminal | active drop | V2 reconciles only unresolved → **waits for sweeper** | DIVERGE → **D6** |
| W5 | Partial/full apply | min(bal,total) | ₹1,000/₹17,084 live; full = unit test | PASS |
| W6 | Balance vs history consistency | hold-aware balance | balance = `api-view-checkout.wallet_amount`, never summed | PASS |
| W7 | No double deduction / premature release | — | risks via **D1/D2** (ref re-mint) | Risk |
| CP1 | Coupon reserve/consume/release | 100% backend | V2 never mints/consumes (code) | PASS (code) |
| CP2 | Coupon money basis | pre-coupon taxable+gst | matches New App (code) | PASS |
| CP3 | Eligibility / MOV | backend decides | V2 display-shortfall only; MOV from summary `reasons` | PASS |
| CP4 | Interaction w/ wallet+tax+delivery | correct stack | 17,085 − 100 + 99 − 1,000 = ₹16,084 live | PASS |

---

## 3. Wishlist / header findings (WS5)

**Symptom (confirmed live, both breakpoints):** no wishlist icon in the V2 homepage header.
- **Desktop header** (`components/Header.tsx:34-38`) = `AccountButton` + `HeaderCartSlot` only — **no wishlist entry on any desktop route** (confirmed live on home and on `/product-category/multimeters`). Reachable only via Account → My Wishlist (`AccountSidebar.tsx:33`).
- **Mobile header** has a wishlist heart (`components/WishlistCount.tsx` → `/account/wishlist`, with a count badge) but only on **browse/PDP** (`MobileTopBar.tsx:73`, gated on `chrome.headerCart`, which is **false for Home** — `lib/chrome.ts:46`). So mobile Home renders only the logo; bottom nav is Home/Explore/Categories/Cart/Account — **no wishlist**.
- **New App (source of truth):** the wishlist heart is on the **Home** header only (`HomeScreen.tsx:171` → `HeaderCompact`, `blocks.tsx:60`), guest→Login, **no count badge**. On browse/PDP the New App header has **no** wishlist.

**Root cause:** placement is **inverted**. The New App's Home-header heart was not ported to V2's Home (mobile), and the desktop header never had a wishlist slot at all. Add/remove via per-product `WishlistButton` works app-wide; persistence is server-backed (`POST/DELETE /api/wishlist/items`, `GET /api/wishlist`). **Proposed correction (not implemented):** render `WishlistCount` in the Home branch of `MobileTopBar.tsx` (ideally via a dedicated `headerWishlist` flag in `lib/chrome.ts` set for `/`), and add a wishlist link beside `AccountButton` in `Header.tsx` for desktop. Also reconcile the **badge** divergence (V2 shows a count; New App Home heart shows none).

---

## 4. New App vs V2 — API parity matrix (WS6)

Full endpoint-by-endpoint trace (browser route → upstream `react-api` endpoint). **Every commerce operation reuses the New App's exact upstream endpoint**, same method, raw-token auth (`Authorization: <token>`, no "Bearer"), `user_id` always the token owner (IDOR-safe). Representative rows:

| Operation | Upstream (New App & V2) | V2 route | Owner |
|-----------|-------------------------|----------|-------|
| session | `api-get-profile` POST | `/api/auth/session` | backend (token never returned to browser) |
| cart get/add/update/remove | `api-get-cart` / `api-add-to-cart` / `api-update-cart-item` / `api-remove-cart-item` POST | `/api/cart[/items/..]` | backend (client sends pid+qty delta, never price) |
| address CRUD + default | `api-user-addresses` / `api-add`/`-update`/`-delete`/`-update-default-address` | `/api/addresses[..]` | backend |
| pincode / courier | `api-show-states` / `api-show-courier-charges` POST | `/api/addresses/resolve-pincode`, `/api/delivery/options` | backend |
| checkout summary | `api-view-checkout` POST + raw token | `/api/checkout/summary` | backend (+ V2 display calc — see R1/R2) |
| coupon apply/remove/list | `api-apply`/`-remove-coupon`, `api-coupon-codes` | `/api/cart/coupon`, `/api/coupons` | backend |
| wallet balance/history/topup | `api-view-checkout` / `api-user-wallets` / `api-add-wallet` | `/api/wallet/*` | backend |
| order place | `api-submit-checkout` POST | `/api/checkout/place` | backend (total=serverGrandTotal, shipping separate) |
| payment status | `api-cashfree-payment-status` POST (auth-exempt) | `/api/payment/status` | backend + **V2 ownership gate** (hardening) |
| reconciliation | `api-dropped-cashfree-transactions` POST | `/api/checkout/dropped` | backend (V2 only sends RECONCILE/USERDROPPED) |
| order detail/history/track | `api-view-order`/`api-my-orders`/`api-track-order` | `/api/orders[..]` | backend |
| wishlist list/add/remove | `api-get`/`api-add`/`api-delete-wishlist` | `/api/wishlist[..]` | backend |

**Parity exceptions found:**
- **D10 (MEDIUM, read-only):** `getCategoryTree()` (`lib/catalog.ts:85`) calls **`api-categories-relationship`**, an endpoint the **New App does not use** (it builds its tree from `api-categories` + `api-category-subcategories`). V2-only live endpoint; no commerce risk.
- **D9 (LOW, display money):** `place/route.ts:133` clamps the **displayed** payable to `min(serverAmount, round(grandTotal+shipCharge))`. If the backend's authoritative `order_amount` ever exceeds V2's locally-computed `grand`, the confirmation shows **less than Cashfree charges**. Mitigated (raw amount stored unclamped; Cashfree sheet shows its own amount). New-App parity of this clamp not verified.
- **R2/R3 (LOW):** V2-side display aggregates (mrp sum, savings, wallet split) are faithful ports/display-only; `storefront_v2` appears **only in comments** (0 calls) — one comment (`validate.ts:11`) is misleading. Dead `getHome()→api-home` (`lib/api.ts:73`) and a stray `lib/coupon-offer 2.ts` are latent cleanup items.
- **R4 (LOW):** coupon-remove forwards a client-supplied `used_coupon_id` (token-bound; low risk).

---

## 5. Confirmed divergences, ranked by severity

| # | Severity | Finding | Evidence | Status |
|---|----------|---------|----------|--------|
| **D1** | **HIGH (money)** | V2 latches **EXPIRED** as terminal & stops polling; New App leaves EXPIRED unlatched to catch EXPIRED→PAID. Risk: double/orphaned paid order, missed late payment. | V2 `payment/status/route.ts:41,49`, `payment-flow.ts:48,59,208`; New App `services/checkout.ts:215-257` (AKT-EXPNOTTERM). V2 comment wrongly claims "New-App parity". | Code-verified both sides; live EXPIRED→PAID **BLOCKED** (no webhooks) |
| **D2** | MED-HIGH (money) | `client_order_ref` re-mints on grand-total change → second order + second wallet hold if a prior same-basket ACTIVE order holds wallet. | `checkout-identity.ts:64,80,257-265`; `place/route.ts:40-41` | Code-verified (identity keying); scenario BLOCKED live |
| **D3** | MEDIUM (money UX) | Stale-cart guard blind to **unit-price drift** (signature = pid:qty+coupon, no price). Order places at fresh server total with no "cart changed" stop. | `shared-cart.ts:127-134`; `summary/route.ts:101`; `place/route.ts:62` | Code-verified |
| **D4** | MEDIUM (defect surface) | Serviceable, selectable address rejected at place: **502 "Customer selected address is not valid"** (CG 494776). UP address succeeds. | Live: `place → 502` body `checkout_unavailable`; UP `place → 200` | **Live-confirmed** (backend-owned message) |
| **D5** | MEDIUM (navigation) | Wishlist header icon inverted (New App=Home; V2=browse/PDP) + **absent on desktop**. | Live both breakpoints; `Header.tsx:34-38`, `MobileTopBar.tsx:73`, `chrome.ts:46` vs `HomeScreen.tsx:171` | Live+code |
| **D6** | LOW-MED | No **prompt** wallet-hold release on backend-terminal orders (waits for sweeper). | `payment-flow.ts:59`; New App `services/checkout.ts:249-285` | Code |
| **D7** | LOW-MED | Payment verdict coarser — V2 never asserts FAILED; declined-but-ACTIVE sits on "processing"; no in-flight second-sheet denial. | `payment-flow.ts:35-44` vs New App `services/checkout.ts:153-272` | Code |
| **D8** | LOW | Cart qty controls diverge from MOQ model (±1 vs jump; client ceiling; QuickAdd first-add=1; sub-min down-step not converted to remove). | `app/cart/page.tsx:162-199`, `QuickAdd.tsx:33`, `shared-cart.ts:245-252` vs `useCart.ts:109-120` | Code + live (stock disable) |
| **D9** | LOW (display money) | Displayed payable clamped to locally-computed grand. | `place/route.ts:133` | Code |
| **D10** | LOW (read-only) | V2-only `api-categories-relationship` for category nav. | `catalog.ts:85` | Code |
| **D11** | LOW (cleanup) | Misleading `storefront_v2` comment; dead `getHome()`; stray `coupon-offer 2.ts`. | `validate.ts:11`, `api.ts:73` | Code |
| **D12** | LOW (by design) | No resume-from-My-Orders (order detail read-only). | `OrderDetailView.tsx:10-15` | Code + live (order detail static) |

---

## 6. Evidence for each PASS / FAIL

- **Backend-authoritative totals:** `PATCH /api/cart/items/12738` returned the full computed cart (`totals.subtotal/coupon/taxable/gst/grand`, `mov`), V2 rendered it; qty 2 → Items ₹17,174 − ₹100 = Total ₹17,074.
- **Guest-cart merge:** guest `GET /api/cart` `{logged_in:false, count:0}` → add pid 27 → after `dev-login`, `GET /api/cart` `{count:4, items include 27}`. Falsifies the "not implemented" comment; server relabels device rows.
- **Stock cap:** "Only 1 left" line → Increase button `disabled`.
- **Address change recalc:** CG selected → delivery "—", Total ₹16,985, "Select delivery option".
- **Wallet partial:** summary `wallet` off `{applied 0, online 1708400}` vs on `{applied 100000, online 1608400, combined_enabled true}`; UI "Pay online now ₹16,084".
- **Place / payment:** UP `place → 200` `{order_id:2074841796997319, status:"ACTIVE", session_id:…, pending:true}`; Cashfree sandbox sheet rendered ₹17,084.
- **Cancel/terminal:** close sheet → `payment/status` ×5 → `order_status:"TERMINATED", paid:false`; `dropped → {released:false, reason:"terminated-no-hold"}`; UI "Order closed"; cart preserved (3 items).
- **D4:** CG `place → 502 {code:"checkout_unavailable", message:"Customer selected address is not valid"}`.
- **D1/D3:** code read directly (file:line above), both repos.

---

## 7. Blocked tests (exact reasons)

| Test | Why blocked |
|------|-------------|
| EXPIRED→PAID late settlement (D1 proof) | Staging has **no Cashfree webhooks**; cannot force an expiry + late settle. Needs device sandbox E2E (akt-sandbox-e2e-recipe). |
| Wallet SETTLE / RELEASE transitions | Same — require backend webhook/sweeper events not present on staging. |
| Full successful payment (PAID) | Would require completing a sandbox payment to assert the PAID render; not completed (code + parity only). |
| Full wallet-cover payment (₹0) | No customer/cart with wallet ≥ order (fixed ₹16,985 cart, ₹1,000 wallet). Unit test only. |
| Backend 5xx on address load | Cannot force on healthy staging; covered by `AddressesPage.dom.test.tsx` (4/4). |
| DB / backend reconciliation evidence | No read-only staging DB access in this session. |
| Rapid double-click place (D-K11) | Not executed; code idempotency + single-fire observation only. |

---

## 8. Backend / API dependencies

- Sole upstream: `react-api` (`API_BASE_URL`), the New App's production backend. No second host, no `storefront_v2` calls.
- Backend owns: all money, stock, coupon reservation/consumption, wallet HOLD/SETTLED/RELEASED, PAID/terminal verdicts, address validation (D4), reconciliation + the wallet/coupon sweeper.
- Staging gaps vs production: no Cashfree webhooks; flat ₹99 courier (Borzo) for all serviceable pincodes.

---

## 9. Remaining risks

1. **D1 is a latent money bug** that staging cannot exercise — it will only appear in production under a real expiry+late-settle, exactly the class of defect that escapes unit tests and surfaces in the field.
2. **D2/D4** can each produce a second order for one basket (ref re-mint; retry after the CG-style late failure).
3. **D3** can show a stale total with no review stop on a mid-checkout price change.
4. Automated gates (tsc clean, Vitest 666 pass, build clean) **do not cover** D1–D4 — they are either untested transitions or backend-owned.
5. Device sandbox E2E remains mandatory before production for the payment/wallet lifecycle.

---

## 10. Final release-readiness recommendation

**Staging:** happy-path cart/checkout/payment-cancel are solid and backend-authoritative.
**Production:** **HOLD.** Recommended gating order (await approval before any fix):
1. **D1 (EXPIRED latch)** — align V2 with AKT-EXPNOTTERM: treat EXPIRED as failed-but-**unlatched**, keep polling, let EXPIRED→PAID settle; only TERMINATED latches. (Smallest fix: `payment/status/route.ts:41` + `payment-flow.ts:47-49`.)
2. **D4 (address select-then-fail)** — surface address validity before/at courier step, or map the backend message to actionable UX. Confirm whether the New App fails as late (backend-shared).
3. **D3 (price-drift stale guard)** — include unit price in the stale signal or re-fetch-and-diff before place.
4. **D5 (wishlist header)** — port the Home heart (mobile) + add a desktop entry.
5. Triage D2/D6/D7/D8; D9–D12 are low/cleanup.
6. Run the **device sandbox E2E** to clear every BLOCKED lifecycle test.

**No fixes have been made. Awaiting approval.**
