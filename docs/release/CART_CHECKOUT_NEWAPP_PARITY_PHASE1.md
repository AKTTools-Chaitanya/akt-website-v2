# Cart & Checkout — New App Parity: Phase 1 Discovery & Gap Analysis

**Status:** Discovery only. Nothing was changed, no branch/PR, no deploy. Awaiting review before implementation.
**Date:** 2026-12-09

## Baselines (verified)

| Side | Repo | Ref | Commit |
|---|---|---|---|
| New App (source of truth) | `/Users/chaitanya/Developer/AKT/nextGenApp` | `release/akt-v53-five-workstreams` | `4f408f7` |
| Website | `…/migration/website_v2` | `fix/g3-rc3-scroll-modal` | `fe42821` (= staging `sha-fe42821`) |

The New App Cart/Checkout/Wallet code in the working tree is **byte-identical** to `release/akt-v53-five-workstreams` (empty diff; that ref is an ancestor of HEAD), so the inventory below reflects exactly that branch. Tailwind breakpoints are the defaults: `sm`=640, `md`=768, `lg`=1024, `xl`=1280.

---

## 1. New App Cart — component & section inventory

**Screen:** `src/features/cart/CartScreen.tsx` (`CartScreen`) — a `FlatList` with header, footer, and an absolute bottom **dock**. State: TanStack Query key `['cart']` via `src/features/cart/useCart.ts`; a Zustand busy-id store `src/features/cart/writes.ts`. Money is **never** summed client-side.

| # | Section | Component / file | Data source | Endpoint | Notes / business rules | Tests |
|---|---|---|---|---|---|---|
| 1 | Header (title, "N items · M pieces", Continue shopping) | inline, `CartScreen.tsx` | `useCart()` | — | itemCount=lines, pieceCount=Σqty | — |
| 2 | Info notice + write-error banner | inline | `useCart()` | — | server's own refusal wording | `cart.test.tsx` |
| 3 | **RewardsTrack** (MOV + nearest-coupon milestone, one scaled track; states A/B/C, "you're here", further-rungs footer) | `src/features/cart/RewardsTrack.tsx` | `useCheckoutMaybe().coupons` + `cart.couponBasis` | `api-coupon-codes` | `bestOffer`/`couponShortfall` (`api/domain/coupon.ts`); nothing decided client-side | `rewardsTrack.test.tsx` |
| 4 | Line rows (76dp image, name, trash, stock pill, pack-step note, stepper, line total) | `Line` in `CartScreen.tsx` | `useCart()` / `CartLine` | `api-get-cart`, `api-add-to-cart`, `api-update-cart-item`, `api-remove-cart-item` | optimistic (`optimistic.ts`), serialised per-pid (`writes.ts`), reconcile re-reads once idle, invalidates **`CART_KEY` + `CHECKOUT_TOTALS_KEY`**; no client stock ceiling | `cart.test.tsx`, `cartStepperOptimistic.test.tsx` |
| 5 | Fallback MOV bar (`!showRewards && mo && !mo.met`) | `CartScreen` footer | `cart.minimumOrder` | `api-get-cart` (`mov*`, flag `app_cart_meta`) | "Add {shortfall} more…"; MOV is coupon-aware, **excludes shipping** | `cart.test.tsx` |
| 6 | SavingsBanner | `src/features/checkout/SavingsBanner.tsx` | `cart.savings` = `saving_price` | `api-get-cart` | **null today** (backend doesn't copy it) → renders nothing | `savingsBanner.test.tsx` |
| 7 | Order summary (`BreakupRows`: Items, Taxable, GST, Discount, Coupon, Delivery="Calculated at checkout", Total, weight, wallet hint) | `CartScreen.tsx` | `totals` | `api-get-cart` | Items row = `couponBasis` (pre-coupon), not the grand-aliased subtotal | `cartBreakup.test.tsx` |
| 8 | Dock: expandable price breakup + sticky Total + **Proceed** | `CartScreen.tsx` | `useCart()` | — | tapping Total toggles breakup; Proceed disabled when `blocked‖empty` | — |
| 9 | CouponSheet (shared picker) | `src/features/checkout/CouponSheet.tsx` | `useCheckout().coupons` | `api-coupon-codes` / `api-apply-coupon` / `api-remove-coupon` | tabs **All/Available/Applied/Used**, manual code ≥3 chars, server wording verbatim | `couponSheet.test.tsx` |

## 2. New App Checkout — component & section inventory

**Screen:** `src/features/checkout/ReviewScreen.tsx` (`ReviewScreen`, route **`CheckoutReview`**). Single collapsed screen (Address→Delivery→Review merged). State owned by `src/features/checkout/CheckoutContext.tsx` (a provider that **wraps the whole navigator and never unmounts**); screens consume `useCheckout()`.

| # | Section | Component / file | Data source | Endpoint | Notes | Tests |
|---|---|---|---|---|---|---|
| 1 | CheckoutHeader "Checkout" / back "Cart" | `parts.tsx` | — | — | — | — |
| 2 | SavingsBanner (`band`, pinned) | `SavingsBanner.tsx` | `totals.savings` | `api-view-checkout` | null today | — |
| 3 | Delivery address (summary + picker) | `review-address`; `AddressScreen.tsx` | `c.addresses` `addressesKey(userId)` | `api-user-addresses` (+ add/update/delete/default, `api-show-states`) | state derived from pincode; guided add when none | `addressPincode.test.tsx` |
| 4 | Billing address (invoice only) | `BillingCard.tsx` (`review-billing`) | `c.billingSameAsDelivery/Draft` | serialised into `api-submit-checkout` (6 `_ship`/`_bill` fields together) | never touches quote; `billingReady` gates Pay when separate | `billingAddress.test.tsx` |
| 5 | Delivery option / courier | `DeliveryOptions.tsx` (`review-delivery`, flat row + sheet) | `c.delivery` from `quoteQ` | `api-show-courier-charges` | **nothing preselected**, no charge until chosen; `shippingrate="{charge}-{courier}"`; belongs to active cart (AKT-DELIVLIFE) | `deliveryPersistence.test.tsx` |
| 6 | GST invoice (collapsible) | `GstCard.tsx` (`review-gst`) | `c.gst`, `c.savedGst` | `api-get-gst-details` / `api-save-gst-details`; on order `company_name,gst_number` | optional, never blocks Pay, not part of order identity | `gstCheckout.test.tsx` |
| 7 | Agent Name (row + sheet, inline clear) | `agent-section` + `AgentSheet` | `c.agents` | `api-agent-lists`; on order `agent_id` (omitted when none) | PII stripped; nothing preselected | `checkoutAgent.test.tsx` |
| 8 | Coupons & offers (named `bestOffer`) / applied block / CouponWin modal | `review-offers`, `CouponWin.tsx` | `useCheckout().coupons` | apply/remove as above | `total_value`=couponBasis; `CouponWin` celebration on confirmed apply | `checkoutCoupon.test.tsx`, `couponWin.test.tsx` |
| 9 | Price details (collapsible): Items total, Taxable, GST, Coupon, Delivery, Paid from wallet, Total=`payable` | `review-price` | `totals` (`toTotals`) | `api-view-checkout` | `itemsTotal = cart_sub_total + coupon.amount` (sub_total is a grand alias) | `cartBreakup.test.tsx`, `amountParity.test.tsx` |
| 10 | Items (OOS block + line list) | `review-items` | `totals` | `api-view-checkout` | collapsible | — |
| 11 | StickyCta (Pay bar) with **wallet row** + secure note | `parts.tsx`, `wallet-row` | `totals.walletBalance` | wallet carried into submit as `payment_type='wallet'` | all-or-nothing; `walletMax=min(balance,total)`; forced off once an order exists | `reviewWalletRow.test.tsx` |
| 12 | Payment overlay (`StatusScreen`) | `StatusScreen.tsx` | server status | `api-cashfree-payment-status`, `api-dropped-cashfree-transactions` | backend is sole authority | `checkoutPayment.test.tsx` |
| 13 | Place order | `pay()`→`payCore()` in `CheckoutContext.tsx` | — | `api-submit-checkout` | idempotency `client_order_ref` per **basketKey**; `canPay = canCheckout && movShortfall===0 && address && option && billingReady` | `cartReview.test.tsx`, `newOrderIdentity.test.tsx` |

## 3. New App API & data-flow map (shared `react-api` endpoints)

Layering: `features → api/services → api/legacy (raw + zod) → api/client`; wire→domain via `api/adapters/*`.

| Action | Endpoint | Key response fields the UI uses |
|---|---|---|
| Load cart | `api-get-cart` | `cart_items[]`, `out_of_stock_items[]`, `cart_sub_total/grand_total/taxable/gst/discount`, `coupon_name/amount`, `cart_total_weight`, `wallet_amount`, `mov/mov_met/mov_shortfall` — **no cart hash field** |
| Add / step / remove | `api-add-to-cart`, `api-update-cart-item` (`type=add\|minus`), `api-remove-cart-item` | status/message (server wording) |
| Checkout totals | `api-view-checkout` | all `cart_*`, `coupon_*`, `used_coupon_id`, `coupon_dropped_*`, `wallet_amount`, `mov*`, `checkout_status` |
| Addresses | `api-user-addresses`, `api-add/update/delete-address`, `api-update-default-address`, `api-show-states` | address fields; `is_default_address` |
| Courier quote | `api-show-courier-charges` | `common_shipping_charges[]`, `fast_delivery_charges`, per-option `courier_name,shippingrate,etd,vehicle_type_id,type` |
| Coupons | `api-coupon-codes`, `api-apply-coupon` (`total_value=couponBasis`), `api-remove-coupon` (`used_coupon_id`) | `coupen_name,discount,min_order,validity_till,already_used` |
| Agents | `api-agent-lists` | `{id, agent_name}` |
| GST | `api-get-gst-details`, `api-save-gst-details` | `org_name, gst_number` |
| Place order | `api-submit-checkout` | `order_id, duplicate, order_reponse.{payment_session_id,order_status,cf_order_id,order_amount}, recovery` |
| Payment | `api-cashfree-payment-status`, `api-dropped-cashfree-transactions` | `order_status, payment_state, wallet_released, order_terminal` |

**Sync contract (the model the website must match):** every cart write invalidates **both** `CART_KEY` and `CHECKOUT_TOTALS_KEY`; Checkout entry calls `activate()→refreshOnEntry()` which invalidates `CHECKOUT_TOTALS_KEY` (deduped 1.5 s) to catch **out-of-app** changes; `totalsQ` is `staleTime:0, refetchOnMount:'always'`. Courier + agent belong to the active cart (`o=`/`g=` are part of `basketKey`).

---

## 4. Matrix 1 — Website **Mobile** vs New App

Legend: ✅ MATCHING · 🟡 PARTIAL · 🎨 VISUAL GAP · ⚙️ FUNCTIONAL GAP · ❌ MISSING · — N/A

| New App section | Mobile verdict | Evidence / gap |
|---|---|---|
| Product cards & quantity controls | ✅ | `app/cart/page.tsx` + `CartDrawer`; optimistic + serial queue (`lib/queue.ts`), stock pills, pack max/stock gating — matches |
| MOV progress bar | ✅ | `components/cart/RewardsTrack.tsx` + fallback; MOV from `api-get-cart` (`app_cart_meta`) |
| Coupon rewards milestones | 🟡 | website RewardsTrack carries MOV + nearest coupon + "you're here", but **no "N more rewards" further-rungs** that the New App shows |
| Coupon discovery & application | 🟡 🎨 | `CouponBox` + checkout `bestOffer` + manual code + eligible list exist; **no tabbed CouponSheet (All/Available/Applied/Used)** and **no CouponWin celebration modal** |
| Wallet balance & usage toggle | ✅ | checkout wallet toggle in pay bar; cart shows a balance hint |
| Savings banner | 🟡 | website maps `saving_price`→savings and renders a green band; New App band is null today — **verify the same figure shows on both live** |
| Price rows (subtotal/taxable/GST/delivery/weight) | ✅ | present on cart + checkout; label wording differs slightly ("Items total" vs "Item subtotal") |
| Delivery option / courier | ✅ | `deliveryBlock` in-place chooser, nothing preselected, "Select delivery option" gate — matches |
| Delivery address | ✅ | `addressBlock` radio list + Change |
| Billing address | ✅ | `billingBlock` invoice-only, "Same as delivery" default |
| GST invoice | ✅ | `gstBlock` collapsible + save-for-next-time (G1) |
| Agent Name | ✅ | `agentBlock` picker + one-tap inline clear |
| Applied coupon presentation | 🟡 | applied state + REMOVE present; **no CouponWin "You saved ₹X" modal** |
| Order summary / Price details | ✅ | `priceCard` (collapsible) |
| Payment information | ✅ | Cashfree web; `PaymentResult.tsx` phases; backend-authoritative |
| Place order | ⚙️ | server-authoritative, but the **`cart_changed` place-time guard is dead** (see §6) |
| Loading/empty/error/disabled/validation | ✅ | covered; **stale-basket is the one functional hole** (see §6) |
| Cart drawer (mobile mini-cart) | — | New App has no drawer; website drawer is desktop-only (acceptable on mobile) |
| Cart→Checkout navigation & basket preservation | ⚙️ | shared `useCart` keeps header/drawer/cart in sync, but **checkout's own summary does not re-read on cart change** (see §6) |

**Remaining mobile ~20%:** (a) tabbed CouponSheet + CouponWin modal; (b) RewardsTrack further-rungs; (c) the stale-basket sync fix (shared with desktop); (d) savings-banner parity check; (e) optional cart price-breakup expand (New App dock) vs the website's static summary card.

## 5. Matrix 2 — Website **Desktop** vs New App (responsive adaptation)

| Dimension | Desktop verdict | Evidence / gap |
|---|---|---|
| Checkout two-column desktop | ✅ (new) | `app/checkout/page.tsx` two-column grid at `xl` (just shipped `fe42821`), sticky summary right |
| Checkout laptop band (1024–1279) | 🎨 | between `sm` and `xl` checkout renders the **single narrow `max-w-xl` (576px) centred column** — a phone-width column with wide empty margins on most laptops; two-column only ≥1280 |
| Cart desktop width | 🎨 | `app/cart/page.tsx` stays `max-w-5xl` with a fixed `21rem` rail at `lg` and **no `xl` treatment** → unused space on wide monitors; inconsistent with checkout's `xl:max-w-7xl` |
| Section order consistency | 🟡 | checkout **mobile vs desktop section order differs** (desktop: address, delivery, GST, billing, agent; mobile groups address+billing+delivery then GST+agent) — a reviewer comparing surfaces notices |
| Price-detail parity (mobile vs desktop) | 🟡 | mobile `priceCard` is **collapsed by default** and omits GST %; desktop `desktopSummary` is **always expanded** and shows `GST (x%)` + Total weight; labels differ |
| Progress / stage indicator | ❌ | no cart→checkout→payment stepper anywhere (New App has no stepper either, but desktop commerce usually expects one — flag for product decision, not a New App gap) |
| Wallet / coupon info on desktop | 🟡 | cart drawer shows **neither wallet nor coupon entry**; RewardsTrack is cart-page only (not drawer); checkout has its own coupon card — asymmetric |
| Basket figure consistency | 🟡 | three surfaces show three headline numbers for one basket (header pill = grand; cart "Items" row = taxable+GST; drawer footer = grand "incl. GST") — by design per code comments, but visually inconsistent |
| Cart drawer necessity | 🟡 | drawer is **desktop-only** (opener is the header pill; `CartCount` `icon` variant is dead code) and duplicates the full `/cart` editing surface — product decision whether to keep both |
| Stale-basket on desktop | ⚙️ | **same root cause as mobile** (see §6); most visible on desktop because the drawer can mutate the cart while checkout is open |

---

## 6. Cart/Checkout stale-state — root cause (verified in code)

**Symptom:** checkout showed 1 item / ₹30 / ₹129 while the cart drawer showed qty 24 / ₹240 / ₹1,200 savings — checkout displayed a basket the cart no longer held.

**Root cause — the checkout freshness signal is inert.**

1. The checkout page fetches its **own** `/api/checkout/summary` (`app/checkout/page.tsx:201` `loadSummary`), **separate** from `useCart`. Its refresh effect (`:220`) depends on `[addressId, gstOpen, gstNumber, gstCompany, useWallet, shippingMethod, cart?.cart_hash]` — i.e. it re-reads on the customer's own choices, and on `cart.cart_hash` changing.
2. **`cart.cart_hash` is hard-coded to `''`.** `lib/shared-cart.ts:173` (`toSummary`, the only mapper from the `api-get-cart` response) sets `cart_hash: ''`; it is never populated. The backend `api-get-cart` **sends no hash field** (confirmed from the New App's own field list). So `cart.cart_hash` is **always the empty string** and **never changes** → a cart content change (drawer, `/cart` in another tab, another device, or a backend-side `AKT-CARTCLR` clear) **never re-reads the checkout summary**.
3. There is **no focus / visibilitychange re-read** of the summary. The `onVisible` handler (`:347`) only does an ownership-gated **payment-status** read, not `loadSummary`. (The New App, by contrast, invalidates `CHECKOUT_TOTALS_KEY` on every cart write **and** re-reads on Checkout entry and on foreground while idle.)

**Three dead consequences of the same bug (all money-adjacent):**
- **"Your cart changed" banner never shows.** `app/api/checkout/summary/route.ts:94`: `changed = passedCartHash!=='' && cart.cart_hash!=='' && passedCartHash!==cart.cart_hash` — `cart.cart_hash` is `''`, so `changed` is always false.
- **Place-time `cart_changed` 409 guard is dead.** `app/api/checkout/place/route.ts:62`: `if (passedCartHash && cart.cart_hash && …)` — never true; the recovery path (`page.tsx:381`) never fires. (Money stays safe — `place` re-prices via `api-view-checkout` server-side — but the UI can show a different basket than is charged: the AMOUNT_MISMATCH_PROCEED class.)
- **Tests pass vacuously.** `lib/__tests__/routes.test.ts` mocks `cartGet` with `cart_hash:'H1'/'OLD'`, exercising a path that cannot occur in production.

**Correct synchronisation model (no backend change required):**
- (a) In `toSummary`, compute `cart_hash` as a deterministic client signature of the authoritative basket — sorted `pid:qty` plus the applied coupon code (and MOV/wallet if desired). This is only a *change signal*; money stays server-authoritative at `place`. It immediately revives the existing checkout refresh dep, the "cart changed" banner, and the place guard.
- (b) Add a deduped **entry re-read** + **foreground (focus/visibilitychange) re-read** of `/api/checkout/summary` while no order is in flight — mirroring the New App's `activate()` + idle foreground read.
- (c) Make the checkout effect also react to a client content signature derived from `cart.items` (not just the server hash), so a mutation via the shared `useCart` refreshes checkout even before the next server read.
- (d) Fix the now-live tests to assert a *computed* hash (non-vacuous).

---

## 7. Existing API reuse opportunities

The website already proxies **every** endpoint the New App uses, through `lib/shared-cart.ts` / `lib/checkout-api.ts`:

| App route | Backend endpoint | Status |
|---|---|---|
| `/api/cart` (GET) | `api-get-cart` | ✅ reused |
| `/api/cart/items` (POST), `/api/cart/items/[pid]` (PATCH/DELETE), `/api/cart/clear` | `api-add-to-cart`, `api-update-cart-item`, `api-remove-cart-item`, `api-clear-cart-items` | ✅ reused |
| `/api/cart/coupon` (POST/DELETE) | `api-view-checkout` + `api-apply-coupon` / `api-remove-coupon` | ✅ reused |
| `/api/checkout/summary` | `api-get-cart` + `api-view-checkout` + `api-show-courier-charges` + addresses | ✅ reused |
| `/api/checkout/place` | `api-view-checkout` + `api-show-courier-charges` + `api-submit-checkout` | ✅ reused |
| `/api/coupons` | `api-coupon-codes` | ✅ reused |
| `/api/agents` | `api-agent-lists` | ✅ reused |
| `/api/delivery/options` | `api-view-checkout` + `api-show-courier-charges` | ✅ exists (appears unused by the checkout page, which uses `summary.shipping_options`) |

**Missing website integration (feature exists in the API, not wired on web):** tabbed coupon browsing (All/Available/Applied/Used) and the CouponWin celebration both run off `api-coupon-codes` / `api-apply-coupon` — already proxied; purely front-end work.

**Insufficient API response:** `api-get-cart` carries **no cart hash** → handle client-side (§6, no backend change). `saving_price` is **not emitted by `api-view-checkout`** (New App's checkout savings band is null) → the website checkout savings band will likewise be empty unless sourced from the cart figure.

## 8. Genuine backend dependencies

**None required** for cart/checkout parity or the stale-state fix — the sync fix is client-side and all features reuse existing shared endpoints.

**Optional (nice-to-have, not blocking):**
- A server `cart_hash`/version on `api-get-cart` would let the server be the change authority instead of a client signature (cosmetic hardening of §6).
- `saving_price` on `api-view-checkout` would let the **checkout** savings band match the cart band. Deferred unless product wants the band on checkout.

Do **not** add a new endpoint; do **not** change Cashfree/order-lifecycle/wallet/coupon accounting.

---

## 9. Ordered implementation roadmap

Each item: New App reference → website component → visual/functional → API dep → regression risk → acceptance test.

### A. Shared functional / state corrections (do first — highest value, lowest surface)

| # | Change | New App ref | Website component | V/F | API dep | Regression risk | Acceptance test |
|---|---|---|---|---|---|---|---|
| A1 | Compute a real `cart_hash` (client signature over pid:qty + coupon) | `useCart.reconcile` invalidating `CHECKOUT_TOTALS_KEY` | `lib/shared-cart.ts` `toSummary` | Functional | none | Low — pure addition; revives existing deps | unit: identical basket→same hash, qty change→different hash; the `routes.test.ts` cart_changed tests become non-vacuous |
| A2 | Checkout entry + foreground (focus/visibilitychange) re-read of summary while idle | `activate()`/`refreshOnEntry` + idle foreground read | `app/checkout/page.tsx` | Functional | none | Medium — must **not** re-read over a placed order (gate on `!pay`) | integration: mutate cart in drawer → checkout totals update without manual reload; no re-read while `pay` phase active |
| A3 | Make checkout react to a client content signature from `cart.items` | `CHECKOUT_TOTALS_KEY` invalidation | `app/checkout/page.tsx` effect deps | Functional | none | Low | drawer qty change reflects on checkout immediately |
| A4 | Confirm "cart changed" banner + place `cart_changed` 409 now fire | needs-review / basket-moved guards | summary/place routes (no code change if A1 lands) | Functional | none | Low | banner shows after external change; place returns 409 on stale hash |

### B. Mobile remaining ~20%

| # | Change | New App ref | Website component | V/F | API dep | Regression risk | Acceptance test |
|---|---|---|---|---|---|---|---|
| B1 | Tabbed coupon sheet (All/Available/Applied/Used) | `CouponSheet.tsx` | new `components/cart/CouponSheet` (on `Sheet` primitive) + `CouponBox`/checkout `couponsCard` | Visual+Func | `api-coupon-codes` (reused) | Low | tabs filter correctly; apply/remove reach existing routes; server wording verbatim |
| B2 | CouponWin "You saved ₹X" celebration | `CouponWin.tsx` | new modal, fired on confirmed apply | Visual | none | Low | shows once per confirmed apply; amount = server `coupon.discount_paise` |
| B3 | RewardsTrack further-rungs ("N more rewards at …") | `RewardsTrack.tsx` states + furtherRungs | `components/cart/RewardsTrack.tsx` | Visual | `api-coupon-codes` | Low | multiple eligible coupons render ordered rungs |
| B4 | Cart price-breakup expand (dock) parity | `CartScreen` dock breakup | `app/cart/page.tsx` summary | Visual | none | Low | tapping total toggles the breakup; figures equal the summary card |
| B5 | Savings-band parity check | `SavingsBanner.tsx` | cart/checkout bands | Visual | (opt) `saving_price` | Low | same figure on cart and (if sourced) checkout; whole rupees; never doubles the coupon |

### C. Desktop parity

| # | Change | New App ref | Website component | V/F | API dep | Regression risk | Acceptance test |
|---|---|---|---|---|---|---|---|
| C1 | Close the 1024–1279 "narrow column" band — bring the two-column checkout in at `lg` (or a fluid cap) instead of only `xl` | responsive adaptation of ReviewScreen | `app/checkout/page.tsx` grid breakpoint | Visual | none | Medium — must keep mobile `< lg` byte-identical and summary column usable at 1024 | screenshots 1024/1280/1440/1920: two-column, no overflow, summary ≥ ~320px |
| C2 | Desktop cart two-column + sensible max width (match checkout `xl:max-w-7xl`) | CartScreen adaptation | `app/cart/page.tsx` (add `xl`) | Visual | none | Medium — keep mobile/`lg` unchanged | wide-monitor cart fills without stretching; mobile unchanged |
| C3 | Reconcile checkout section order across breakpoints (or document the intentional desktop order) | ReviewScreen group order | `app/checkout/page.tsx` two trees | Visual | none | Low | mobile and desktop list sections in the same logical order |
| C4 | Price-detail label/expansion parity (mobile shows GST %, consistent labels) | `review-price` | `priceCard` vs `desktopSummary` | Visual | none | Low | identical labels; GST % shown on both (or neither) |
| C5 | Decide cart-drawer role on desktop (keep as quick-edit vs retire; add wallet/coupon or keep minimal) | New App has no drawer | `components/CartDrawer.tsx` | Product/Visual | none | Low | product decision; if kept, headline number matches `/cart` |

### D. Consistency polish (optional)

| # | Change | V/F | Risk | Acceptance |
|---|---|---|---|---|
| D1 | One headline basket number across header pill / cart / drawer | Visual | Low | same figure or clearly-labelled distinct figures across all three |
| D2 | Remove dead `CartCount` `icon` variant | Cleanup | none | grep shows no usage; build clean |

---

## Constraints honoured in this discovery
No code/branch/PR/deploy. No change to Cashfree, payment verification, order lifecycle, wallet accounting, coupon reservation/consumption, or production API contracts. New App is the source of truth; desktop is a responsive adaptation of the same experience, not a new design. Every figure stays server-authoritative. **Awaiting review before any implementation.**
