# G3 — Product Discovery, Category Architecture & My Account Gap Analysis

**Type:** Discovery, comparison & architecture planning **ONLY**. No application/CSS/backend/PHP code changed, no new endpoints, no payment/wallet/data writes, no deployment, no PR merge. This document is the plan; implementation is a later, separately-approved phase.
**Date:** 2026-12-03
**Author method:** live study of the legacy production site (read-only) + three parallel read-only source deep-dives of the New App + inspection of V2 source, fixtures and the shared backend contracts.

## Commit SHAs & systems inspected
| System | Location | Commit / ref |
|---|---|---|
| **V2 website** (target) | `github.com/AKTTools-Chaitanya/akt-website-v2` · local `…/migration/website_v2` · staging `v2.mrtechnobaba.co.in` | `main` **`864cada7e2a2e4f3a2e8208e3151377f8dff9ee7`** |
| **New App** (primary functional reference) | `/Users/chaitanya/Developer/AKT/nextGenApp` | branch `feat/ov2-pending-label` **`15925c5`** |
| **Legacy website** (production reference) | `https://akinfotools.com` (PHP 7.1 / CodeIgniter 3 HMVC `react-api`) | live, read-only |
| **Governing docs** | `migration/CLAUDE.md` (deploy contract), `claude/growth-roadmap.md`, `docs/testing/G3.1_WEBSITE_UIUX_AUDIT_2026-12-03.md` | — |

**Legacy routes examined (read-only, no account ops, no writes):** `/`, `/categories`, `/product-category/<cat>`, `/product-category/<cat>/<subcat>` (e.g. `mobile-repairing-tools/microscope`), the Sort+Filter drawer, `/user/login`, and the link taxonomy of the homepage (`/product/{latest,popular,bestsells,deals}`, `/product-category/popular-brands/<brand>`, `/order/track`, `/support/index`, `/product/wishlist`, `/product/cart`, `/user/*`).

**Primary evidence artifacts:** New App staging fixtures `docs/fixtures/staging/api-categories-relationship.json` (the authoritative 3-level tree), `api-my-orders.json`, `api-get-profile.json`, etc.; handover `docs/handover/API_AND_DATA_MODEL.md`; New App docs `docs/new-app/{02,20,22,24,25}`.

---

## 1. Existing AKT website (legacy `akinfotools.com`) findings

The legacy storefront is the **URL + SEO reference** we must not break at cutover. It runs on the SAME `react-api` PHP backend V2 talks to.

**Category presentation.** A top-level category page (`/product-category/mobile-repairing-tools`) renders a **left vertical rail of subcategories** (icon + label, "All" first, current one checked) beside the product grid, a **"Filter" button** (opens a drawer — not a stacked sidebar), a "Popular" sort, item count, and SEO description + H1. A subcategory page (`/product-category/mobile-repairing-tools/microscope`) keeps the same left rail (siblings) and shows a **3-segment breadcrumb** `Home › Mobile Repairing Tools › Microscopes For Mobile Repairing`.

**Filtering.** One unified **Sort + Filter bottom-sheet**: Sort chips (Popular, Price ↑, Price ↓, Newest, Featured, Title A-Z), Brand chips (≈20, multi-select), **Price range Min/Max**, Clear all / Apply. *(The price range is a legacy-PHP-listing feature; it is NOT available on the shared `api-app-search` engine V2 uses — see §4/§9.)*

**URL taxonomy (the canonical structure):**
| Thing | Legacy URL pattern |
|---|---|
| Category | `/product-category/<cat-slug>` |
| Subcategory | `/product-category/<cat-slug>/<subcat-slug>` |
| Brand-as-category | `/product-category/popular-brands/<brand-slug>` (18 brands) |
| Product detail | `/product/details/<slug>_<numeric-id>` (id suffix) |
| Collections | `/product/latest`, `/product/popular`, `/product/bestsells`, `/product/deals` |
| Brands index | `/brands`, `/product/allbrands` |
| Account | `/user/login`, `/user/*` (wallet badge shows ₹ in header) |
| Orders | `/order/track/` |
| Support / complaints | `/support/index`; product request `/product/uploadpro` |
| Wishlist | `/product/wishlist` |

**Auth.** Phone (+91) → **"SEND OTP VIA SMS"** → OTP. Identical method to V2 and the New App.
**Account journeys** (observed from nav, not entered — no production account ops): wallet (header ₹ badge → `/user/login` when signed-out), order tracking (`/order/track`), wishlist, support (`/support/index`). Functional detail for these comes from the New App (same backend) in §6, since logging into production to inspect them is out of scope.

**Divergence vs V2 (the SEO-equity risk):** legacy canonicalises **two-segment** category paths (`/product-category/<cat>/<subcat>`), whereas V2 today links subcategories as **single-segment** (`/product-category/microscope`). V2's catch-all accepts both, but the canonical/link form must be reconciled before an indexable launch (§5, §12).

---

## 2. New App implementation inventory (primary functional reference)

**Architecture (reuse this layering):** `screen/hook → src/api/services/* → src/api/legacy/* (wire) → src/api/client.ts → PHP react-api`, with `src/api/domain/*` (types) and `src/api/adapters/*` (wire→domain). V2 mirrors it as a BFF: `app/api/**/route.ts → lib/*-api.ts → PHP react-api`.

**HTTP contract (identical for app & V2, verified in code):**
- Every call is `POST application/x-www-form-urlencoded` (a few static lists are `GET`). `src/api/client.ts:89`.
- Auth header is the **raw token**, no `Bearer` prefix. `client.ts:96`; V2 `lib/auth-api.ts:82`.
- Envelope: HTTP 200 always; `{status:true|false, data:{…}, message}`. `status:false` whose message is in `EMPTY_MESSAGES` ("Records not found.", "Order is not tracked.", …) means **empty, not failure**. `client.ts:164`.
- **REST_Controller verb-suffix trap:** action `api-xxx` maps to a PHP method with a verb suffix (`api-add-wallet` → `addmoneywallet_post`); wrong verb → wrong method/404. All the actions below are the literal strings the client sends.
- **AKT-IDOR pattern:** several endpoints *require* a `user_id` field for CI validation then **ignore** it and bind identity to the token owner. Send a placeholder (V2 already sends `user_id:'0'`); it can never cross customers.
- **Offline = paused, not failed** (TanStack Query `networkMode:'online'`): absence of data ≠ empty; the UI must branch on `isOfflineStall(fetchStatus, data!==undefined)` before showing skeleton/empty, or it tells a customer "no orders"/"no balance" when the request never ran. This rule recurs across orders, wallet, support — replicate it in V2's query layer.

**Discovery surface (catalog + search):** `CategoriesScreen` (2-col category grid + Categories|Brands toggle) → `CategoryBrowseScreen` (**two-pane: left `CategoryRail` of subcategories + right product grid**, auto-selects first subcategory) for a **category**; `ListingScreen` (flat grid) for a **subcategory or brand**; `CollectionScreen` (computed home shelves). All product grids are the **same `GET api-app-search`** engine (facets/sort/paging/stock on one call); `CollectionScreen` is the exception (`POST api-products`, no facets/sort). **Browsable depth = TWO levels** (Category → Subcategory); the 3rd level exists in data but the app never browses it, and the PDP's 3-segment `categoryPath` is computed but **not rendered**.

**My Account surface:** `LandingScreen` (hub: identity + 5 rows — My orders / My addresses / Wallet / My wishlist / Help & Support — + Log out / Delete account) → `OrdersScreen` (paid/unpaid lanes), `OrderDetailScreen`, `OrderTrackScreen`, `AddressesScreen`/`AddressFormScreen`, `WalletScreen` (balance + history + top-up), `DeleteAccountScreen` (OTP + type-DELETE, feature-flagged), support flow (`HelpScreen` → category → issue → select order → form → my requests → request detail → track). Profile is **read-only** (no edit screen — MISSING in the app too). Coupons live **only in checkout**, not under account. **Refunds: MISSING entirely** (no screen, no endpoint; support deliberately hides return/refund/wallet groups from self-service).

---

## 3. Full category hierarchy & route mapping

### 3.1 The authoritative tree (`api-categories-relationship`, staging fixture)
Response: `{status, data:{ categories:[{category_id, category_name, category_slug, Subcategories:[{subcategory_id, subcategory_name, subcategory_slug, Subsubcategories:[{subsubcategory_id, subsubcategory_name, subsubcategory_slug}]}]}], img_path }, message}`.

**Totals: 12 categories · 64 subcategories · 130 sub-subcategories** — a genuine 3-level taxonomy. Level-3 is concentrated, mostly **brand/model leaf nodes**:

| category_id | category_slug | #subcats | #sub-subcats |
|---|---|---|---|
| 5 | mobile-repairing-tools | 26 | 5 |
| 6 | touch-glass-oca-glass | 4 | **56** (samsung-touch, redmi-glass, …-oca-glass) |
| 7 | mobile-spare-parts | 12 | **60** (charging-flex, main-lcd-flex, finger-sensor … by brand) |
| 8 | stencils-ic | 8 | 5 |
| 9 | oca-machine | 3 | 0 |
| 10 | mobile-accessories | 1 | 0 |
| 11 | software | 2 | 0 |
| 12 | oca-sheet-polarizer | 2 | 0 |
| 13 | co2-laser-and-plotter | 3 | 0 |
| 14 | **comming-soon** | 0 | 0 | *(the misspelled placeholder category — G3.1 D-16; backend data)* |
| 16 | mobile-motherboard | 2 | 4 |
| 20 | mobile-phone-ic | 1 | 0 |

`img_path` base: `https://mrtechnobaba.co.in/assets/upload/category/` (staging).
**IDs are the join key; slugs are for deep links.** Category and subcategory id-spaces **overlap and are not interchangeable** (category 5 ≠ subcategory 5) — a known New App trap (`useTargetNavigation.ts`).

### 3.2 Route mapping across the three systems
| Level | Legacy URL | New App nav | V2 route (today) | V2 listing data source |
|---|---|---|---|---|
| Browse hub | `/categories` + mega links | `CategoriesScreen` tab | `/categories` (flat grid) | `api-categories` + relationship tree |
| Category | `/product-category/<cat>` | `CategoryBrowse{catId}` (rail+grid) | `/product-category/<cat>` (catch-all) | `api-app-search?cat_id=` |
| Subcategory | `/product-category/<cat>/<subcat>` | `Listing{scatId}` (flat) | `/product-category/<cat>/<subcat>` **or** `/product-category/<subcat>` | `api-app-search?scat_id=` |
| **Sub-subcategory** | *(not surfaced)* | **none (MISSING)** | `/product-category/<cat>/<subcat>/<subsub>` resolves + breadcrumbs, **but pins to parent `scat_id`** | `api-app-search?scat_id=` ⚠️ over-broad |
| Brand | `/product-category/popular-brands/<brand>` | `Listing{brandId}` | `/product-category/popular-brands/<brand>` | `api-app-search?brand_id=` |
| Collection | `/product/{latest,popular,bestsells,deals}` | `Collection{source}` | `/collections/<slug>` | `api-app-home` section keys |
| Product | `/product/details/<slug>_<id>` | `Product{id,slug}` | `/product/details/<slug>` | `api-product-detail` |
| Search | smart-search | `Search` (`api-app-search` mode=search) | `/search?q=` | `api-app-search` |

**Key facts for planning:**
- V2's catch-all `/product-category/[...slug]` already **resolves all 3 levels with breadcrumbs** (`lib/catalog.ts resolveListing`, consumes `api-categories-relationship`). The hierarchy *data* is solved.
- **The functional hole:** `api-app-search` exposes only `cat_id / scat_id / brand_id` — **no `sscat_id`** — so a sub-subcategory PLP returns the *whole parent subcategory*, not the narrowed leaf set. SEO/breadcrumb are correct; the product set is not. (The Meili index already has `sscat_*` filterable, so the fix is a thin PHP param, not a reindex — see §9.)
- V2 links subcategories as single-segment today; the canonical form should become the legacy two-segment path for SEO parity (§12).

---

## 4. New App vs V2 — category / discovery functionality matrix
| Capability | Legacy site | New App | V2 today | Gap / action |
|---|---|---|---|---|
| Top-category directory | ✅ | ✅ grid | ✅ `/categories` flat | OK |
| **Category→subcategory drill-down UI** | ✅ left rail | ✅ CategoryBrowse rail | ❌ **no rail / no mega-menu** | **BUILD** (data already resolved) |
| Subcategory listing | ✅ | ✅ flat | ✅ (catch-all) | OK |
| **Sub-subcategory listing (narrowed)** | ⚠️ not surfaced | ❌ | ⚠️ resolves+breadcrumbs but **over-broad** | **BACKEND dep:** add `sscat_id` to `api-app-search` |
| Brand listing | ✅ | ✅ | ✅ | OK |
| Breadcrumbs | ✅ | ❌ (data only) | ✅ **V2 ahead** | OK |
| Facets (brand, category, in-stock) | ✅ | ✅ | ✅ (`CatalogView`, 4 dims) | OK |
| Sort | ✅ 6 keys incl. Featured/Title | ✅ 5 keys | ✅ 5 keys (relevance/price↑↓/discount/newest) | minor parity |
| **Price-range filter** | ✅ (legacy PHP) | ❌ (not in `api-app-search`) | ❌ | not reusable via shared API — note only |
| Mobile filter drawer | ✅ bottom sheet | ✅ FilterPanel sheet | ❌ **filters stacked above products** (G3.1 D-03) | **BUILD** (adopt sheet) |
| Search + suggest | ✅ | ✅ (`mode=suggest`, PDP targets) | ✅ but suggest→`/search?q=` not PDP | minor (slug mapping) |
| Collections | ✅ | ✅ `api-products` whitelist | ✅ `/collections/<slug>` | OK |
| "All products" browse | ✅ | ✅ (per category) | ❌ `/search` empty → `/categories` | optional |

---

## 5. Desktop & mobile-web category UX recommendations

> Preserve AKT branding and the existing V2 design system (tailwind tokens: brand red `#E3170D`, Lato, warm neutrals, single `shadow-pinned` elevation — note G3.1 D-01b: the `shadow-card`/`shadow-hover` tokens are currently undefined). **Do not copy the native two-pane app screen 1:1** — translate its *behaviour* to responsive web. No new theme.

### 5.1 Desktop
- **Category mega-menu in the header** (new `CategoryNav` row below the search bar). On hover/focus of a top category, a panel lists its subcategories (and, for the two deep categories — touch-glass-oca-glass, mobile-spare-parts — a third column of sub-subcategories). Data source already available: `api-categories-relationship` (V2 reads it). Keyboard-navigable, `aria-expanded`, Escape to close. This is the single biggest discovery win and needs **no new API**.
- **Category landing page** (`/product-category/<cat>`): hero/H1 + SEO intro (collapsible), a **subcategory tile strip** (image + name, from the tree), then the product grid with the existing left **filter sidebar** (keep V2's ≥1024 sidebar) + sort. Breadcrumb at top (V2 already renders).
- **Subcategory page**: same layout; where a subcategory has sub-subcategories, show a **chip row of sub-subcategory links** above the grid (until the `sscat_id` backend param lands, each chip is a navigable breadcrumb that currently lists the parent set — label it honestly or gate the chips behind the backend fix; see §9/§13).

### 5.2 Mobile-web
- **Progressive drill-down**, not the desktop two-pane: `/categories` (top categories) → category page shows a **subcategory list** (tap-through) → subcategory grid. Breadcrumb + browser Back both work (V2's history/scroll restoration already verified in G3.1 §4).
- **Replace the stacked filter panel with a bottom-sheet "Filters" drawer** (G3.1 D-03) modelled on the legacy drawer + the New App `FilterPanel`: in-stock toggle, brand multi-select, category/subcategory single-choice, sort — draft-then-Apply, "Clear filters" keeps the subcategory. This fixes the "products pushed ~1500px below the fold on every phone/tablet" finding.
- **Subcategory rail as a horizontal scrollable chip strip** under the H1 (space-efficient alternative to the native vertical rail), current one highlighted.
- **Navigation-state preservation:** keep V2's SPA Link nav + scroll restoration (verified working); ensure the filter drawer state and selected subcategory survive a PDP visit + Back.

### 5.3 Wireframe sketch (text)
```
DESKTOP category page
┌───────────────────────────────────────────────┐
│ Header: logo | search | account | cart         │
│ CategoryNav: [Repairing Tools▾][Spare Parts▾]… │  ← NEW mega-menu
├───────────────────────────────────────────────┤
│ Home › Mobile Repairing Tools                  │  ← breadcrumb (exists)
│ H1 + intro (collapsible)                        │
│ [Subcategory tiles: Microscope · Multimeter …] │  ← NEW
│ ┌─Filters─┐  Sort▾   2,083 items                │
│ │ in-stock│  ┌─────┬─────┬─────┬─────┐          │
│ │ brands  │  │card │card │card │card │          │
│ │ subcat  │  └─────┴─────┴─────┴─────┘          │
│ └─────────┘  … grid, pagination                 │
└───────────────────────────────────────────────┘

MOBILE category page
[≡ Home › Mobile Repairing Tools]
[H1]  [intro ▸]
[ Microscope ][ Multimeter ][ Separators ]  ← chip rail (scroll-x)
[ Filters ⌄ ]        [ Sort ⌄ ]              ← open bottom-sheets
┌───────┬───────┐
│ card  │ card  │  … grid
```

---

## 6. My Account — complete feature inventory

For each: New App screen → backend endpoint(s) + contract → business rules → tests → V2 status. All endpoints POST + token-auth + owner-scoped unless noted. (Full citations in the deep-dive source files listed in §14.)

**1. Account hub** — `session/LandingScreen.tsx`. Identity + 5 rows + logout/delete. Fetches only the session check (`api-get-profile`). V2: **minimal** (`app/account/page.tsx` = identity + one "addresses" link + logout).

**2. Profile (read-only)** — `api-get-profile` `{user_id}`→`{user:{id,user_phone,user_email,username}}`. Email normalises placeholder forms (`noemail_*`, `*.invalid`, `delete_*`) to "". **Profile edit: MISSING in app AND V2.** V2 already shows read-only profile via its session route.

**3. Login & OTP** — phone→OTP→(email for new customers). `api-mobile-login` `{phone}`→`{status,customer_email(discarded),message}`; `api-resend-otp`; `api-verify-otp` `{phone,otp_code,device_id}`→`{access_token,data:{user}}` or `status:false "Please fill the email."` (EMAIL_REQUIRED); `api-verify-email-phone-otp` `{phone,email,device_id}`. Phone `/^[6-9]\d{9}$/`; resend 60s; email-gate 10-min resumable; all OTP security server-owned; `customer_email` must never be displayed (enumeration oracle). **V2: ✅ fully implemented** (`LoginModal.tsx` + `app/api/auth/*` + `lib/auth-api.ts`), token in **httpOnly cookie `akt_app_token`**.

**4. Session/token** — validate via `api-get-profile`; forced sign-out on "Unauthorized access."; `restored_unverified` may READ, must `ensureVerified()` before mutate; `SignedOutReason = expired|logout|deleted`. **V2: ✅** (`lib/auth.ts`, `lib/session.ts` self-heal).

**5. Logout** — `api-logout` (header only), best-effort (clears local session regardless), resets cart to empty, invalidates caches. **V2: ✅** (`app/api/auth/logout`).

**6. Address book** — `api-user-addresses` (list), `api-add-address`, `api-update-address` (+`address_id`), `api-update-default-address` (**`is_default_address:1` MANDATORY** — AKT-ONEDEFAULT, else server adds a 2nd default), `api-delete-address` (hard delete, safe — orders copy address text), `api-show-states` `{postcode}`→state (state is **server-derived from pincode**, never posted). Resolve single default via `effectiveDefaultId()` = first flagged row (flag not uniquely enforced; one customer had 23). No phone field; backend enforces ~10-char min the app doesn't mirror → surface server message. **V2: ✅ fully implemented** (`app/account/addresses` + `lib/addresses-api.ts` + routes; correctly posts `is_default_address:1`). **V2 differences:** uses per-row `is_default` (no `effectiveDefaultId` resolution — could show multiple badges if backend returns multiple); no address `kind` selector, no delivery-instructions, single-step form vs app's pincode-first two-step.

**7. Wallet balance** — **not its own endpoint**; `wallet_amount` rides on `api-get-cart` / checkout totals / orders header. Shown balance = **spendable** = settled − holds (only cart/checkout return it). **MUST NOT** use `api-user-wallets.wallet_amount` (raw settled, overstates by held amount). A balance change must invalidate **all three** caches (`invalidateWalletBalance`). **V2: ❌ MISSING** (no UI/lib/routes).

**8. Wallet transaction history** — `api-user-wallets` `{user_id,page,limit}`→`{data:{wallets:[{id,transaction_id?,order_id?,type('add'|'minus'),amount,remarks?,cashfree_order_status?,status,created_on}],wallet_amount}}`. Status from the **ledger** (`status` 0 written/1 settled/2 released) + `type`, never from `cashfree_order_status` (used only to tell a failed top-up from an unfinished one). `released`→label **"Not charged"** (not "Refunded"). Only settled rows show a signed amount; a pending top-up settles **in place** (same id). `created_on` is zone-less IST — format as-written. Paging = "page came back full". **V2: ❌ MISSING.**

**9. Wallet top-up** — `api-add-wallet` `{user_id,amount,type:'add'}`→`{order_id,order_reponse:{payment_session_id}}` then `api-cashfree-payment-status` `{cashfree_order_id,type:'wallet'}` (no auth; sole success authority; reads `order_reponse.order_status`: PAID→paid, ''/ACTIVE→pending, else→failed). **Server validates amount only as `required`** — client enforces whole rupees, min ₹1, max ₹200000. **Nothing debited at creation** (row `status=0`); abandoned sheet costs nothing; unreadable status stays **pending**, never "failed". Double-tap guarded by sync latch. **V2: ❌ MISSING** — but web-compatible: the website was moved onto this same Cashfree top-up path (2026-10-03), and `lib/cashfree-web.ts` already exists (G2.x). Use the **Web** SDK, not the native one.

**10. Coupons / offers** — **no account-side screen** (app or V2). Checkout-only: `api-coupon-codes` (GET), `api-apply-coupon`, `api-remove-coupon`. `api-coupon-codes` returns every coupon (no server filter); client hides expired by `validity_till` and already-used by `already_used` (no per-customer column in `akt_coupen_tbl`). **V2: ✅ checkout-side** (`app/api/coupons`, `CouponBox.tsx`); an account "Offers" surface would be net-new (optional).

**11. Account deletion** — `DeleteAccountScreen` (transparent modal, **outside the signed-in route group** so it outlives the session): explain → OTP → type "DELETE". `api-request-account-deletion` `{}`→`{deletion_ref,masked_phone,otp_expires_in}` **or** `blocked:true,reason(wallet_balance|order_in_progress|payment_in_flight)` **or** `code:'disabled'` (feature-flag OFF, checked first); `api-confirm-account-deletion` `{deletion_ref,otp}` (**idempotent on ref**; gates re-run at confirm); `api-account-deletion-status` `{deletion_ref}` (**no auth** — session revoked by then). Retention disclosure (Play): keeps orders/invoices/GST/payment history. On success → `signOut('deleted')` + clear caches. **Server-side feature flag.** **V2: ❌ MISSING** (no UI/routes/lib).

**12. Wishlist** — app has `AccountWishlist` row; V2 has `lib` remnants but no account link (wishlist buttons on cards are inert — G3.1 D-08). Adjacent, lower priority.

---

## 7. New App vs V2 — account functionality matrix
| Feature | New App | V2 today | Reusable backend | Action |
|---|---|---|---|---|
| Account hub | ✅ 5 rows | ⚠️ minimal (addresses + logout) | — | **Expand hub** |
| Login & OTP | ✅ | ✅ | `api-mobile-login`/`-verify-otp`/… | OK |
| Session/token | ✅ | ✅ (httpOnly cookie) | `api-get-profile` | OK |
| Logout | ✅ | ✅ | `api-logout` | OK |
| Profile view | ✅ read-only | ✅ read-only | `api-get-profile` | OK |
| Profile edit | ❌ (also absent) | ❌ | — none | leave MISSING |
| Address book | ✅ | ✅ | `api-user-addresses`/add/update/default/delete/`api-show-states` | parity polish (`effectiveDefaultId`, kind field) |
| **Wallet balance** | ✅ | ❌ | cart/checkout `wallet_amount` | **BUILD** |
| **Wallet history** | ✅ | ❌ | `api-user-wallets` | **BUILD** |
| **Wallet top-up** | ✅ | ❌ | `api-add-wallet` + `api-cashfree-payment-status` (Web SDK) | **BUILD** |
| **My Orders list** | ✅ lanes | ❌ | `api-my-orders` | **BUILD** |
| **Order detail** | ✅ | ❌ | `api-view-order` | **BUILD** |
| **Invoice/GST** | ✅ | ❌ | `api-view-order-invoice` (auth HTML, NOT public link) | **BUILD** |
| **Order tracking** | ✅ | ❌ | `api-track-order` | **BUILD** |
| **Reorder** | ✅ | ❌ | `api-reorder` (destructive) | **BUILD** |
| **Support / complaints** | ✅ | ❌ | `api-support-requests`/`api-customer-support`/`api-support-follow-up` | **BUILD** |
| Coupons (account) | ❌ | ❌ (checkout only) | `api-coupon-codes`/apply/remove | optional |
| **Account deletion** | ✅ flagged | ❌ | `api-request/confirm/-status-account-deletion` | **BUILD** |
| Refunds | ❌ | ❌ | **none** | cannot build — no API |
| Wishlist | ✅ | ⚠️ inert | (wishlist endpoints) | optional |

---

## 8. API reuse & contract mapping
**Direction (unchanged):** V2 reuses the SAME production `react-api` as the New App. **No `storefront_v2`, no duplicated business logic, no new endpoints, no PHP edits in this phase.** Every account/discovery feature maps to an existing action the app already calls; V2 consumes them through its BFF (`app/api/**/route.ts → lib/*-api.ts`), forwarding the raw token server-side (httpOnly cookie) and sending the AKT-IDOR placeholder `user_id`.

**Discovery endpoints:** `GET api-categories`, `GET api-category-subcategories?category_id&limit=1`, `GET api-brands`, `GET api-app-search` (mode=suggest|search; params `q,page,cat_id,scat_id,brand_id,brand,category,in_stock,sort`), `POST api-product-detail`, `POST api-products` (collections whitelist). **V2 already consumes** `api-app-search`, `api-product-detail`, suggest, and additionally `api-categories-relationship` (full tree). **Only new consumption needed:** wire the relationship tree into a mega-menu/rail UI (no new API).

**Account endpoints (all already in production, web-compatible):** auth set (V2 has), address set (V2 has), `api-get-profile`, `api-logout`, `api-user-wallets`, `api-add-wallet`, `api-cashfree-payment-status`, `api-my-orders`, `api-view-order`, `api-view-order-invoice`, `api-track-order`, `api-reorder`, `api-support-requests`, `api-customer-support`, `api-support-follow-up`, `api-request/confirm/-status-account-deletion`.

**Web-compatibility notes:** use the Cashfree **Web** SDK (`lib/cashfree-web.ts`) for top-up (session creation is identical); read wallet **spendable** balance from cart/checkout, never `api-user-wallets.wallet_amount`; reproduce the **three-cache** wallet invalidation; render invoices through the **authenticated** `api-view-order-invoice` HTML, never the public `order/invoice/<id>` link (IDOR — order ids are time-derived/guessable); replicate **offline-is-paused** branching; `api-reorder` is **destructive** (replaces cart) — confirm first; `client_order_ref` is checkout-time only (not an order-history key).

---

## 9. Missing functionality & dependencies
**Genuine backend dependency (the one place a capability is missing):**
- **`sscat_id` filter on `api-app-search`.** Needed so sub-subcategory PLPs (and any 3rd-level browse) return the narrowed leaf set instead of the whole parent subcategory. The Meili index **already** has `sscat_*` filterable, so this is a **thin PHP param addition behind a flag, not a reindex**. Until it lands, sub-subcategory listings are necessarily parent-scoped — either gate the sub-subcategory chips or label them honestly. *(Out of scope to implement here; a separate backend change under `migration/CLAUDE.md`'s deploy contract.)*

**Features with NO reusable backend (cannot be built web-side without new backend work):**
- **Refunds** — no endpoint anywhere; the app shows none. Do not promise a refund surface.
- **Profile edit** — no mutation endpoint; absent in the app too.
- **Delivery-confirmed ("Delivered") state** — `order_status` caps at 3 (shipped); true delivery is knowable only for ~9% Shiprocket orders. Web cannot show "Delivered" for the rest, same as the app.
- **Native scan tracking journey** — Shiprocket-only (~4% of orders have an AWB/feed) and flag-gated; expect `shipment:null` as normal and fall back to the order-id-keyed `tracking_url`.

**UI-only gaps (data/API already exist):** category mega-menu + subcategory rail; mobile filter drawer; wallet UI; orders/detail/tracking/invoice/reorder UI; support UI; account-deletion UI; fuller account hub; (optional) account coupons/offers and wishlist.

---

## 10. Proposed reusable component architecture
Shared across discovery + account, built on the existing V2 design tokens (define the missing shadow tokens first — G3.1 D-01b):
- **Navigation:** `CategoryNav` (desktop mega-menu), `CategoryDrilldown` (mobile progressive list), `SubcategoryRail` / `SubcategoryChips`, `Breadcrumbs` (exists — reuse), `AccountNav`/`AccountSidebar`.
- **Discovery:** `CategoryTile`, `SubcategoryTile`, reuse `ProductGrid`/`ProductCard`, `FilterSheet` (mobile drawer) + keep desktop `FilterSidebar`, `SortControl` (reuse `SortSelect`).
- **Account:** `AccountDashboardCard` (tile per section), `OrderCard` + `OrderDetailSections` (items / price-details / address / timeline), `OrderTimeline`/`TrackingPanel`, `WalletBalanceCard`, `WalletTxnRow`/`WalletHistoryList`, `TopUpSheet`, `AddressCard`/`AddressForm` (reuse existing), `SupportCategoryList`/`SupportForm`/`RequestDetail`, `DeleteAccountFlow`.
- **Cross-cutting:** one accessible **`Dialog`/`Sheet` primitive** (aria-modal + focus-trap + scroll-lock + inert-when-closed — unifies LoginModal/CartDrawer/filter/sort/top-up; fixes G3.1 D-02/D-04/D-05); shared `EmptyState` / `LoadingState` / `ErrorState` / `OfflineState` (encode the offline-is-paused rule once); a shared `useAuthedQuery` wrapper carrying the token + IDOR placeholder + three-cache wallet invalidation + offline-stall handling.

**Shareable most widely:** `ProductGrid`/`ProductCard`, the `Dialog/Sheet` primitive, the four state components, `Breadcrumbs`, and the query wrapper — used by category pages, search, PDP, cart, checkout and account alike.

---

## 11. Recommended implementation sequence (phased; each separately approved)
**Phase A — Category discovery & filters (highest reach, no backend dep):** mega-menu + mobile drill-down + subcategory rail/chips (data already resolved); the mobile **FilterSheet** (fixes G3.1 D-03); reconcile canonical two-segment category URLs + sitemap coverage of subcategory pages. *Sub-subcategory chips gated on Phase 0 below.*
**Phase 0 (backend, parallel, separate task under the deploy contract):** add `sscat_id` to `api-app-search` behind a flag → unlocks correct sub-subcategory PLPs.
**Phase B — Wallet:** `lib/wallet-api.ts` + `app/api/wallet/{,history,topup,status}` + balance card/history/top-up (Web SDK), with the three-cache invalidation.
**Phase C — Orders:** My Orders (lanes, full-page paging) → Order detail (money rules, coupon row, paid-only invoice) → Tracking (Shiprocket feed + `tracking_url` fallback) → Reorder (confirm) → (resume-payment is a large companion flow; schedule explicitly).
**Phase D — Support/complaints:** help hub → category (hide return/refund/wallet groups) → form (ORDER_REQUIRED, multipart `img0..2`) → my requests → detail → follow-up.
**Phase E — Account deletion** (flagged) **+ fuller hub** wiring all sections; optional account coupons/offers + wishlist.
Design-system groundwork (shadow tokens, Dialog/Sheet primitive, state components) lands **before/with Phase A** since everything reuses it.

---

## 12. Regression testing requirements
- **Reuse the New App's behavioural tests as the spec** (don't invent rules): orders lanes + full-page paging + offline-stall (`orders.test`, `ordersFilters.test`, `ordersFailure.test`); order-detail money/coupon-row/date parsing; tracking normalizer (`orderTrack.test` + `realShipment.fixture.json`); wallet balance-source + history-from-ledger + top-up authority (`wallet.test`, `walletHistory.test`, `topup.test`); address one-default/`effectiveDefaultId` (`addressOneDefault.test`); account-deletion gates/idempotency/flag-off (`deleteAccount*.test`); support visibility/validation (`categoryVisibility.test`, `supportForm.test`); catalog rail/facet/`categoryPath` (`categoryBrowse.test`, `catalog.test`); suggest debounce/abort (`useSuggest.test`). Port the assertions to V2's vitest (node env; `jest-roots`/vitest config).
- **Money invariants (full proof):** wallet spendable-balance source, three-cache invalidation, top-up nothing-debited-at-creation, invoice paid-only + authenticated endpoint, reorder-is-destructive confirm, coupon totals unchanged. **Preserve all existing checkout/payment/Cashfree/wallet/coupon/refund/reconciliation invariants** (G2.x) — no regressions.
- **SEO/URL regression:** canonical two-segment category URLs, breadcrumb JSON-LD, sitemap now covers subcategory (and, post-Phase 0, sub-subcategory) pages; no broken legacy-equity redirects at cutover.
- **A11y/responsive regression:** the new mega-menu/drill-down/filter-sheet keyboard + screen-reader correct; carry G3.1 fixes (Dialog/Sheet primitive) into every new modal.
- **Device/offline:** verify the offline-is-paused branch on orders/wallet/support (don't show "no orders"/"₹0" on a stalled request).

---

## 13. Risks & unresolved questions
1. **Sub-subcategory correctness depends on a backend change** (`sscat_id`). Until Phase 0 ships, 3rd-level PLPs are parent-scoped — decide: gate the chips, or ship with an honest label. *(Biggest functional risk.)*
2. **Canonical URL migration** (single→two-segment) risks SEO equity if redirects aren't mapped; needs a redirect table + sitemap update and owner sign-off before indexable launch.
3. **Resume-payment** (unpaid order → reopen Cashfree session) is a large, flag-gated companion flow with wallet-held-at-creation math; scope it explicitly inside Phase C rather than assuming "order detail" is small.
4. **Refunds / profile edit have no backend** — out of scope unless the owner commissions new backend work; don't surface them.
5. **Wallet balance correctness** is easy to get wrong on web (wrong source overstates by held amount; missing a cache leaves checkout spending a stale figure) — the three-cache rule is load-bearing.
6. **Legacy price-range filter is not reusable** via `api-app-search`; either accept no price filter (New App parity) or commission a backend facet — decide with the owner.
7. **"Delivered" is unknowable** for ~91% of orders; set expectations in the tracking UI.
8. **Production account journeys were not entered** (no prod account ops); account behaviour is taken from the New App on the shared backend. If the owner wants the legacy *site's* exact account screens mirrored, a staging-account walkthrough is a follow-up.
9. **Backend changes follow `migration/CLAUDE.md`** (diff-first, backup-outside-webroot, php7.1 -l, staging-first, dark-by-default flag, evidence) — Phase 0 is a separate, carefully-gated task, not part of the web build.

---

## Completion summary (per request)
- **Commit SHAs inspected:** V2 `864cada` · New App `15925c5` · legacy `akinfotools.com` live.
- **Legacy routes examined:** `/`, `/categories`, `/product-category/<cat>`, `/product-category/<cat>/<subcat>`, Sort+Filter drawer, `/user/login`, homepage link taxonomy (collections, popular-brands, order/track, support, wishlist, user/*).
- **New App screens discovered:** catalog (Categories, CategoryBrowse, Listing, Collection, Brands, Product), search (Search, FilterPanel, SortSheet), account (Landing hub, Addresses, AddressForm, Wallet, DeleteAccount), orders (Orders, OrderDetail, OrderTrack, Reorder), support (Help, Category, Issue, SelectOrder, Form, MyRequests, RequestDetail, TrackOrder), auth/session.
- **APIs discovered:** discovery (`api-categories`, `api-category-subcategories`, `api-brands`, `api-app-search`, `api-product-detail`, `api-products`, `api-categories-relationship`) + account (`api-get-profile`, auth set, `api-logout`, address set + `api-show-states`, `api-user-wallets`, `api-add-wallet`, `api-cashfree-payment-status`, `api-my-orders`, `api-view-order`, `api-view-order-invoice`, `api-track-order`, `api-reorder`, support set, account-deletion set).
- **Category hierarchy:** 12 / 64 / 130 (cat/subcat/subsubcat); V2 resolves all 3 + breadcrumbs but has **no browse UI** and **over-broad sub-subcategory PLPs** (needs `sscat_id`).
- **My Account gaps in V2:** wallet, orders, order detail/tracking/invoice/reorder, support, account deletion, fuller hub (auth + addresses already done; refunds/profile-edit have no backend).
- **Recommended experience:** desktop mega-menu + mobile drill-down + filter bottom-sheet, reusing V2 design tokens and the shared API.
- **Reuse:** same production `react-api` for everything; no `storefront_v2`, no new endpoints (one thin backend `sscat_id` dependency).
- **Phased sequence:** A discovery/filters (+Phase 0 backend) → B wallet → C orders → D support → E deletion/hub.

**Status:** discovery & architecture complete. **No code changed, nothing deployed or merged.** Await approval before any implementation (and before the Phase 0 backend change).
