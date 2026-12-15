# My Account → "Order Again" / Buy Again — New App ↔ Website V2 parity audit

**Date:** 2026-12-12  **Phase:** 1 (INVESTIGATION ONLY — no code changed, nothing committed/deployed)
**Source of truth:** the *latest* New App staging implementation, verified directly against current code.
**Repos read:** New App `~/Developer/AKT/nextGenApp`; Website V2 `.../migration/website_v2`.

Every claim below was traced to the code cited. The one open item (production backend route) is
classifier-blocked from live verification and is marked **UNKNOWN — needs live re-check** with its
evidence and the strong prior.

> **Terminology.** Two *separate* features share the words "order again":
> - **Buy Again** — a rail of *individual products you've paid for before*, add-to-cart per card.
>   Backed by `api-app-buy-again`. This is what both the New App rail/screen and V2 `/account/buy-again`
>   implement. **This is the subject of this audit.**
> - **Reorder (rebuild order)** — re-order a *whole past order*; destructive `api-reorder` wipes the
>   cart and refills it from one order. New App `ReorderSheet`/`restoreCart`; V2 `/api/orders/reorder`.
>   Adjacent, not the same feature — noted where it intersects, not audited in full.

---

## 1. New App implementation — files + flow  (CONFIRMED)

**Files**
- `src/features/home/sections/BuyAgainSection.tsx` — the Home rail (app-owned section).
- `src/features/home/BuyAgainScreen.tsx` — the "View All" full-history screen.
- `src/features/home/useBuyAgainProducts.ts` — rail data hook (ids → catalogue).
- `src/features/home/useBuyAgainAll.ts` — View-All paged hook (`useInfiniteQuery`).
- `src/features/home/useAddToCart.ts` — the shared card cart control (MOQ/pack logic).
- `src/api/services/orders.ts` → `buyAgainHistory()`; `src/api/legacy/orders.ts` → `legacyOrders.buyAgainHistory()`.
- `src/api/legacy/product.ts` → `byIds()` (catalogue hydrate, `include_oos=1`, order re-imposed).
- `scripts/backend-patches/buyagain.php` — the backend endpoint this depends on (route + controller method).

**Flow & business rules (as coded today)**
1. **Entry point.** Home only — *not* in "My Account". The admin places a `buy_again` section in
   `akt_app_home_section_tbl`; `BuyAgainSection` renders it (`registry.ts`). **That admin row IS the
   on/off switch** (`buyagain.php` header: "NO FLAG… that row IS the switch").
2. **Qualifies:** products the customer has **PAID** for (`payment_status = 1`), deduped by product,
   **newest paid purchase first** (`GROUP BY pid ORDER BY MAX(created_on) DESC`). Unpaid baskets excluded.
3. **Two-step data split (deliberate).** `api-app-buy-again` returns **ids only** (+ optional
   `buys`/`last_bought`), scoped to the **token owner** (`akt_owner_key(email)`, posted `user_id`
   ignored — AKT-IDOR). Then `api-products?type=ids&include_oos=1&fields=index` returns **live**
   price/stock/MOQ. A remembered price is never shown.
4. **Rail size:** `section.max` (admin-controlled). "View All" shown only when `total > section.max`
   (total is the server count before the rail cap).
5. **Availability / OOS:** sold-out products **stay** (`include_oos=1`), keep their position, render
   out-of-stock (with a notify affordance via `onNotify`). Deleted/disabled products are **not returned**
   by the catalogue and **drop silently**.
6. **Order integrity:** the server's id order is **re-imposed** client-side (defends the production
   `api-products` bug where a missing `ids` branch returns the whole catalogue — `legacy/product.ts`).
7. **Add-to-cart = pack/MOQ aware.** First add = **`moq.min` pieces (the pack)**, not 1; `+` steps by
   `moq.jump`; `−` at the pack floor removes the line. Server is authoritative; refusals show the
   server's own wording. (`useAddToCart.ts`.)
8. **Quantity NOT carried over** from history — adds at the card's current minimum (history qty is
   intentionally discarded; MOQ may have changed).
9. **Meta line per card:** `"4 orders · Mar 2026"` from `buys` + `last_bought` (`buyAgainMeta`). Null-safe:
   a card with no history line is the resting state, not degraded.
10. **View-All screen** is a **paged infinite list** with a paging guard (short page **or** no-new-ids =
    end), so it is correct against both the current 20-cap endpoint and a future paged one.
11. **States:** loading = skeletons; error = `ErrorBanner` + retry; empty = "Nothing to buy again yet" +
    Browse; signed-out = rail not drawn (self-hides); deep-linked View-All when signed out = empty state
    (not a sign-in wall, by design).

---

## 2. Website V2 — files + current behavior  (CONFIRMED)

**Files**
- `components/BuyAgain.tsx` — Home "Order again" rail.
- `app/account/buy-again/page.tsx` — the "View all" page (reached from `/account` hub too).
- `app/api/buy-again/route.ts` — BFF `GET /api/buy-again`.
- `lib/orders-api.ts` → `buyAgainIds()`; `lib/api.ts` → `getProductsByIds()`.
- `components/ProductCard.tsx` + `components/QuickAdd.tsx` — card + add control.
- `components/HomeSections.tsx` — positions the rail; `app/page.tsx` injects `<BuyAgain/>`.
- `app/account/page.tsx` — "Order again" hub link → `/account/buy-again`.
- `components/ReorderTeaser.tsx` — **dead/unused** older placeholder (not imported anywhere).

**Behavior**
- `GET /api/buy-again`: `validatedSession()` (401 guest) → `buyAgainIds(token, user.id)` →
  `getProductsByIds(ids)` → `{ products, total: ids.length }`; `force-dynamic`, `no-store`.
  On any backend failure → **502** (`OrdersUnavailableError`).
- `buyAgainIds()` accepts bare-number **or** `{pid}` object shapes, dedups, returns `number[]` —
  **discards `buys`/`last_bought`.**
- `getProductsByIds()`: `api-products type=ids include_oos=1 fields=index`, **re-imposes requested
  order**, filters to requested ids (same defense as New App). Caches `revalidate:60`.
- **Rail** (`BuyAgain.tsx`): fetch, slice to `RAIL_MAX = 10`, "View all" link when `total > 10`. Renders
  **nothing** for guest/empty/502 (never pollutes ISR cache, never leaves a gap). Ownership re-checked
  on bfcache restore on the View-all page (`useRevalidateOnRestore`, AKT-V2-P1-09).
- **View-all** (`/account/buy-again`): single fetch, states loading/guest/error/empty/ready, renders
  `ProductGrid`. No paging.
- **Placement:** `HomeSections` injects the rail at a **fixed slot** — right after `latest_products`
  (New Arrivals), else at the end. `buy_again`/`recently_viewed` are explicitly stripped from the
  server section feed (`lib/home.ts` `PERSONALISED_KEYS`) so they can't enter the shared ISR cache.
- **Add-to-cart** (`QuickAdd.tsx`): first add = **1 unit** (`add(item,1)`); `+`/`−` step by **1**
  (`setQty(qty±1)`). Shows a "Pack of N" label on the card but the control does not honor it.

---

## 3. Comparison table

| Dimension | New App (truth) | Website V2 | Verdict |
|---|---|---|---|
| Entry point | Home rail + View-All screen | Home rail + `/account/buy-again` + `/account` hub link | DIFFERENT (web also surfaces it under My Account — intended) |
| Qualifying set | paid products, newest-paid first, deduped | same ids (same endpoint) | CONFIRMED parity |
| Identity/ownership | token owner, posted `user_id` ignored | token owner via `validatedSession`; `user_id` ignored | CONFIRMED parity |
| Ids-only + live price/stock | yes (`include_oos=1`) | yes (`include_oos=1`) | CONFIRMED parity |
| Server order re-imposed | yes | yes | CONFIRMED parity |
| OOS kept & shown | yes + notify affordance | yes ("Sold out"); **no notify** | DIFFERENT (minor) |
| Deleted/disabled drop | yes | yes | CONFIRMED parity |
| Per-card meta "N orders · Mon YYYY" | yes | **no** (`buys`/`last_bought` discarded) | NOT IMPLEMENTED |
| Add-to-cart MOQ/pack | pack-of-`min`, step `jump`, server-authoritative | **1 unit, step 1** | DIFFERENT BEHAVIOR (needs cart-layer check) |
| History qty carried over | no (by design) | no | CONFIRMED parity |
| Rail size | `section.max` (admin) | hardcoded `10` | DIFFERENT |
| "View all" trigger | `total > section.max` | `total > 10` | DIFFERENT (same shape) |
| View-all paging | paged infinite + guard | single fetch, no paging | DIFFERENT (both ≤20 today) |
| Admin places/enables rail | **yes — the section row is the switch** | **no — rail always shows if paid history exists**; fixed position | DIFFERENT BEHAVIOR |
| States (loading/empty/error/retry) | skeleton/empty/error+retry; guest=hidden | present; guest=sign-in prompt on View-all | CONFIRMED parity (guest View-all differs, reasonable for web) |
| Backend endpoint | `api-app-buy-again`→`buyagainids_post` | same | see §5 |
| Tests | rail/view-all/order/band unit tests | **none for buy-again** | NOT IMPLEMENTED |

---

## 4. Confirmed missing functionality + defects

1. **(CRUX / BLOCKER — see §5) Production lacks the endpoint (CONFIRMED live 2026-12-12).** The entire
   V2 feature is **dark in prod**: `buyAgainIds` → throw → route 502 → rail silently hidden and
   `/account/buy-again` shows "temporarily unavailable." Works only against staging.
2. **Per-card history meta line is NOT IMPLEMENTED.** `buyAgainIds()` returns `number[]` and throws
   away `buys`/`last_bought`, so the New App's `"4 orders · Mar 2026"` line cannot render on web even
   where the backend supplies it (staging). *(Confirmed against the staging contract.)*
3. **Add-to-cart ignores MOQ/pack (DIFFERENT BEHAVIOR).** `QuickAdd` adds 1 and steps by 1 while the
   card advertises "Pack of N" and the New App adds the pack and steps by jump. Risk: a customer can
   attempt a sub-pack quantity. **Needs verification of whether the V2 cart/backend (`api-add-to-cart`)
   re-clamps to MOQ** — if it does, this is a UX/label mismatch; if not, it's a correctness defect.
   *Note: shared across all V2 listings, not buy-again-specific.*
4. **Admin control of the rail is lost on web (DIFFERENT BEHAVIOR).** New App renders `buy_again` only
   when the admin inserts the section row, at the admin's chosen position. V2 shows the rail whenever the
   customer has paid history and pins it after New Arrivals — ignoring both the enable switch and the
   server-chosen slot. (Defensible given ISR caching, but it diverges from the admin's authority.)
5. **No View-all paging (DIFFERENT).** No longer merely forward-looking: **staging already carries the
   paging patch** (`AKT-BUYAGAIN-PAGING`), so the endpoint pages there today — V2's single-fetch view-all
   does not use it and shows only the first page.
6. **OOS card lacks a "notify me" affordance** present on New App rail cards (minor).
7. **No tests** for `buyAgainIds` / `getProductsByIds` / the route / the rail / View-all page (coverage gap).
8. **Dead code:** `components/ReorderTeaser.tsx` is unused (cleanup, not a defect).

Not a defect (parity confirmed): ownership binding, ids-only + live hydrate, order re-imposition,
OOS retention, deleted-drop, no-qty-carryover, empty/error/retry states, guest silence on the rail.

---

## 5. Backend API compatibility — staging vs production  (the crux)

**Contract (verified in code).** `api-app-buy-again` → `react-api/User/buyagainids_post`. Reads
`akt_checkout_tbl WHERE payment_status=1 AND user_id=<akt_owner_key(email)> GROUP BY pid ORDER BY
MAX(created_on) DESC LIMIT ≤20`. Returns `data.pids` as **either** bare numbers (pre-patch) **or**
`{pid,buys,last_bought}` objects (post-patch `buyagain.php`). Owner = token; posted `user_id` ignored.
V2's `buyAgainIds` is contract-compatible with both shapes. **This is an ADD (new route + new method),
delivered by a patch script — not a core-repo endpoint.**

- **Local snapshot** (`old-php-source`): has `reorder_post` (the patch anchor) but **no**
  `buyagainids_post` and **no** `api-app-buy-again` route. (Snapshot is stale regardless.)
- **Prior live verification (2026-12-04, memory `akt-account-endpoints-idor-verified`):** staging had
  the route + method; **production had neither**.
- **Re-verified live this session (2026-12-12, read-only SSH grep, user-approved):**
  - **STAGING** — route present (`config/routes.php:148` → `react-api/User/buyagainids`), method present
    (`User.php:4273` `buyagainids_post`), and it now **also carries the paging patch**
    (`AKT-BUYAGAIN-PAGING` at ~`User.php:4310`) — i.e. staging supports the `page` param + `buys`/`last_bought`.
    (routes.php mtime 2026-12-09, User.php 2026-12-11.)
  - **PRODUCTION** — route **ABSENT**, method **ABSENT**. Both files were redeployed recently
    (routes.php 2026-12-09, User.php 2026-12-11), so prod is actively maintained — buy-again simply was
    **not included** in those deploys.

**Verdict: CONFIRMED — `api-app-buy-again` is still staging-only; production lacks it as of 2026-12-12.**
**This gates everything** — V2's client code is already correct; the only backend question is deployment
of this one additive endpoint to production. (The `buyagain.php` patch is production-safe by design:
adds-only, two-direction DB guard, `.bak` backups, `php -l` with rollback — but applying it is a Phase-2
deploy, not part of this investigation. Note staging is now a *paging* superset of `buyagain.php`, so the
exact production patch to apply must be reconciled with staging's current `buyagainids_post`.)

**Hard rules observed:** no `storefront_v2`; no pricing/stock/cart/checkout logic duplicated in Next.js
(all deferred to shared `react-api`); no backend API changed. The only backend action implied is
*deploying the existing additive endpoint*, not modifying any API.

---

## 6. Recommended minimal implementation plan (Phase 2 — await approval)

Client is ~90% there. Minimal, no new business logic in Next.js:

1. **Gate on the backend.** Confirm `api-app-buy-again` on production (§5). If absent, Phase 2 = apply
   `buyagain.php` to prod via the sanctioned recipe **first** (separate, approved step).
2. **Carry the meta line.** Change `buyAgainIds` → return `{id, buys, lastBought}[]` (don't discard the
   object fields); thread `buys`/`last_bought` through `/api/buy-again` → `ProductGrid`/`ProductCard` and
   render `"N orders · Mon YYYY"` (port `buyAgainMeta`). Null-safe; no change where the backend sends bare numbers.
3. **MOQ/pack in `QuickAdd`** — align first-add to `min_order` and step to the jump, OR confirm the cart
   backend re-clamps and keep as-is with a corrected label. (Decide cross-site, since it's shared.)
4. **Honor admin control (decision needed).** Either (a) read whether the server's home feed contains a
   `buy_again` section before showing the rail (respect the switch + position), or (b) explicitly accept
   the web divergence and document it. Lowest-risk minimal: keep current behavior, document it.
5. Optional/low priority: OOS "notify me" affordance; View-all paging only if `buyagain_paging.php` ships.
6. **Tests** (see §8).

Out of scope / do NOT do: introduce `storefront_v2`; duplicate pricing/stock/cart logic; change any
backend API; alter lifecycle behavior.

### MOQ verification result (read-only staging `Product::addtocart`, 2026-12-12)
Verified live, not inferred from the route comment:
- **First add is SAFE.** `addtocart` promotes a posted `quantity == '1'` to the product's `min_order`
  (`$added_quantity = (min_order>0 && quantity=='1') ? min_order : quantity`). So V2's `QuickAdd`
  `add(item,1)` lands the full pack server-side — no sub-pack order via the first add.
- **The stepper is the real gap.** `addtocart` rejects any quantity where `added_quantity % jump_value
  != 0` ("sold in bundles… steps of N"). V2's `QuickAdd` steps by **1**, so for bundle products with
  `jump_value > 1` the `+`/`−` controls produce quantities the backend refuses. This is a **cross-site
  cart defect** (every listing's stepper), not buy-again-specific → its own workstream.
- (Also noted in passing, not ours: a concurrency comment in `addtocart` about duplicate `akt_cart_tbl`
  rows under concurrent adds — unrelated to MOQ.)

---

## 7. Exact files that would need modification (Phase 2)

- `lib/orders-api.ts` — `buyAgainIds` returns objects (ids + buys + lastBought).
- `app/api/buy-again/route.ts` — pass meta through alongside `products`.
- `lib/types.ts` (or a small view type) — product-with-meta for the grid.
- `components/ProductGrid.tsx` + `components/ProductCard.tsx` — render the meta line (+ a `buyAgainMeta` helper, e.g. `lib/buy-again.ts`).
- `components/QuickAdd.tsx` (+ `lib/cart.ts` if clamping client-side) — MOQ/pack (shared-site decision).
- `components/HomeSections.tsx` / `lib/home.ts` — only if choosing to honor the admin switch/position.
- `components/ReorderTeaser.tsx` — delete (dead).
- **Backend (separate approved deploy, not a Next.js change):** apply `scripts/backend-patches/buyagain.php` to production if §5 confirms it's missing.

---

## 8. Test cases required

**Unit — `buyAgainIds` (`lib/__tests__`):** bare-number payload → ids; object payload → ids + meta;
mixed/garbage elements dropped; dedup; `status:false` → `[]` (not error); non-array `pids` → `[]`.
**Unit — `getProductsByIds`:** order re-imposed to requested ids; whole-catalogue response filtered to
requested ids (production `api-products` bug); OOS row kept; deleted id dropped; empty → `[]`.
**Unit — meta formatter:** `(4,"2026-03-…")` → `"4 orders · Mar 2026"`; `(1,…)` → `"1 order · …"`;
`(null,null)` → null; bad date → count only.
**Route — `/api/buy-again`:** 401 guest; 200 `{products,total}`; 502 on `OrdersUnavailableError`;
`no-store`.
**Component — rail:** hidden for guest/empty/502; "View all" only when `total>10`; slices to 10.
**Component — View-all:** loading/guest/error+retry/empty/ready.
**MOQ (if client-clamp chosen):** first add = `min_order`; step = jump; floor removes line.
**Regression/ownership:** bfcache restore re-checks auth (signed-out never shown cached history).
**Backend contract (staging, read-only):** `api-app-buy-again` returns `data.pids` object shape;
owner-scoped (a forged `user_id` can't read another customer's history).

---

### Classification summary
- **CONFIRMED parity:** ownership, ids-only+live hydrate, order re-imposition, OOS retention,
  deleted-drop, no-qty-carryover, core states, rail guest-silence.
- **NOT IMPLEMENTED:** per-card meta line; buy-again tests.
- **DIFFERENT BEHAVIOR:** MOQ/pack add; admin enable/placement of rail; rail size `10`; view-all paging;
  OOS notify; guest view-all prompt.
- **CONFIRMED BLOCKER:** `api-app-buy-again` is **staging-only; absent on production** (re-verified live
  2026-12-12). V2 Order Again is dark in prod until the endpoint is deployed. **This gates Phase 2.**

*All facts above are from direct code reads this session, including a user-approved read-only grep of the
live staging + production source. No assumptions remain on the gating item.*
