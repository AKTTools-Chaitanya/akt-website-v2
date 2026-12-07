# C1 — Sub-Subcategory (3rd-level) Filtering: Implementation Plan

**Type:** Planning only. No code, commits, PRs, deploys, index writes, or settings changes were made.
**Date:** 2026-12-07.
**Follows:** `C1_SUBSUBCATEGORY_FILTERING_INVESTIGATION.md`.
**Baselines:** website `main` @ `54b1631` · staging image `sha-54b1631` · New App `4f408f7` · governing doc `migration/CLAUDE.md`.

> This plan corrects two assumptions from the investigation, both now verified read-only:
> 1. The index `api-app-search` uses is **`app_products`** (staging) / **`prod_app_products`** (prod) — config `app_search_products_index` — **not** `products`. The `products` index is the separate V2 site-listing/feed/sitemap index and is untouched here.
> 2. The configured runtime key (`instant_search_key`) is **admin-capable** (it reads settings: `GET …/settings/filterable-attributes` → HTTP 200), not search-scoped. So the Meili question was fully answerable read-only. (That the runtime search path uses an admin-capable key is over-privileged, but it is pre-existing and out of C1 scope — do not change it here.)

---

## 1. Meili question — RESOLVED (read-only, no settings changed)

All probes ran against staging Meili on loopback (`http://127.0.0.1:7700`, index `app_products`) via `ssh akt`. The admin key was read into a shell variable and never echoed.

| Question | Answer | Evidence |
|---|---|---|
| Does the stored document contain `sscat_id`? | **NO** | `GET /indexes/app_products/documents?limit=1` → full field set is `id, name, slug, sku, tags, brand_id, brand, cat_id, cat, scat_id, scat, sscat, stock_note, image, price, mrp, discount_pct, qty, in_stock, min_order, jump, created_ts, best_selling`. `grep -c sscat_id` = **0**. It stores **`sscat`** (the *name*), not the id. |
| Is `sscat_id` in `filterableAttributes`? | **NO** | `GET …/settings/filterable-attributes` → `["brand","brand_id","cat","cat_id","discount_pct","in_stock","price","scat","scat_id"]`. |
| Does filtering on it work today? | **NO (hard error)** | `POST …/search {filter:"sscat_id = 1"}` → `{"code":"invalid_search_filter","message":"Attribute \`sscat_id\` is not filterable…"}`. Control `scat_id = 2` → `estimatedTotalHits: 77` (matches the API-level 77 from the investigation). |
| Is a reindex necessary? | **YES** | The id is neither stored nor filterable. Making it filterable alone is insufficient — the field must first be written onto every document, which requires re-running the indexer. |
| Index size | 9,386 documents | `GET …/stats` → `numberOfDocuments: 9386`. |
| Does the data source already expose the id? | **YES** | `api-products?fields=index` SQL already `SELECT`s `p.sscat_id` and joins `sscat_name` (react-api `Product.php:211`). **No backend data/feed change needed.** |

**Conclusion:** the id is dropped at the **indexer**, not the backend. The indexer (`scripts/app-search/build_app_search_index.mjs`, in THIS repo) maps the api-products row → Meili doc and (a) renames `sscat_name`→`sscat` while **omitting `sscat_id`** (`toDoc`, line ~106), and (b) omits it from `filterableAttributes` (line ~164). Fixing both + a reindex makes `app_products` filterable by `sscat_id`.

**No access is missing.** The remaining operational unknown is only the **production** reindex procedure/credentials (see §6), not any evidence about the index itself.

---

## 2. Backend design (`modules/react-api/controllers/Search.php`, PHP 7.1 / CI3)

Per `migration/CLAUDE.md`: diff-first, back up outside web root, `php7.1 -l`, dark-by-default flag `enabled=0`, flag-off byte-identical, verify with evidence, rollback = flip flag.

### 2.1 Feature flag
- **Name:** `app_search_sscat` (sibling of the existing `app_search_v1`). **Ships `enabled=0`.** Added to `akt_feature_flag_tbl` with label/group/description (dashboard `/admin/featureflags`, super-admin only).
- Gates **only** the `sscat_id` addition; the rest of `api-app-search` is unchanged whether on or off.

### 2.2 The change (two call sites, additive)
Today both read a fixed id list via `$this->input->get()`:
- `hasIdFilter()` (line ~154): `foreach (array('cat_id','scat_id','brand_id') …)`
- `filters()` (line ~162): `foreach (array('cat_id','scat_id','brand_id') as $k) { $v=(int)…get($k); if ($v>0) $parts[]="$k = $v"; }`

Introduce a shared id-key list that appends `sscat_id` **only when the flag is on**:
```php
$ids = array('cat_id','scat_id','brand_id');
if (function_exists('feature_flag') && feature_flag('app_search_sscat')) $ids[] = 'sscat_id';
```
and iterate `$ids` in both methods. Everything else (brand/category name ORs, in_stock, price range, sort, paging, facets) is untouched.

### 2.3 Validation & edge cases (no new validation needed — the existing `(int) > 0` guard covers them)
- **Missing / empty / non-numeric** `sscat_id` → `(int)` = 0 → `if ($v > 0)` skips it → no filter term. Identical to today.
- **Zero** → skipped (same guard).
- **Unknown / non-existent id** (e.g. `999999`) → `sscat_id = 999999` is a *valid* Meili filter that returns **0 hits** — a legitimate empty listing, not an error. The website already renders empty results safely.
- **Combined with `scat_id`** → the terms **AND** (same as cat+scat+brand do today). A `sscat_id` whose parent differs from the posted `scat_id` yields an empty set (correct). The website always resolves a sub-subcategory within its parent, so it posts a consistent pair.
- **Injection:** `sscat_id` is cast to `int` and concatenated as a bare integer, exactly like the three existing ids — no quoting/escaping concerns.

### 2.4 Backward compatibility
Additive + flagged. Flag-off: the id list is byte-identical to today, so `cat`/`scat`/`brand` listings, facets, sort, and paging are unchanged. Flag-on: `sscat_id` ANDs into the existing Meili filter string; no response-shape change.

### 2.5 Hard ordering constraint (critical)
`feature_flag('app_search_sscat')` **must not be flipped on until `sscat_id` is live-filterable in the target index** (§3). Otherwise `filters()` emits `sscat_id = N`, Meili returns `invalid_search_filter` (HTTP ≠ 200), `Search.php::meili()` returns `null`, and the endpoint answers *"search unavailable"* for every query — a full search outage, not a graceful degrade. **Reindex first, then deploy backend flag-off, then flip.**

### 2.6 Rollback
Flip `app_search_sscat` → `enabled=0` (instant, no deploy) → `filters()` stops emitting the term; behaviour reverts to today even if the index still carries the attribute. Plus the `.bak` of `Search.php` in `/root/akt-backups/web-bak-archive` per the contract.

---

## 3. Indexer change + reindex (`scripts/app-search/build_app_search_index.mjs`, THIS repo)

This is where `sscat_id` is actually enabled. Two one-liners + a rebuild:
1. **`toDoc()` (line ~106):** add `sscat_id: num(p.sscat_id),` beside the existing `scat_id`/`sscat`. (`p.sscat_id` is already present in the `fields=index` row — verified.)
2. **`filterableAttributes` (line ~164):** add `'sscat_id'`.
   - *(Optional, only if we later want to show the sub-sub name — add `'sscat'` to `displayedAttributes` on line ~166. Not required for filtering.)*
3. **Reindex** `app_products` by running the script with `ONLY=products` (rebuilds only the product index; leaves `app_terms` alone).

**Mechanism & caveat:** `replaceIndex()` (line ~144) is a **destructive in-place rebuild** — `PATCH settings` → `DELETE` all documents → re-`POST` in batches of 1000. During the run (9,386 docs) the index is briefly emptied/repopulating, so **search is degraded until it finishes**. Run at low traffic on staging. The environment guards (required `API_BASE_URL`, `APP_PRODUCTS_INDEX`, `APP_TERMS_INDEX`, `MEILI_ADMIN_KEY`; prod requires `prod_`-prefixed indexes + the `akinfotools.com` API) make a cross-environment rebuild refuse rather than mis-target.

**Additive & safe pre-flip:** adding the field + filterable attribute changes nothing for existing queries (none filter on `sscat_id` until the backend flag is on), so step 3 can land well ahead of the backend flip.

---

## 4. Website follow-up design (after backend support is live — do NOT implement now)

All in this repo; small and mechanical:
- **`lib/catalog.ts` `resolveListing()` sub-subcategory branch (~305–328):** add a `sscatId` to the `ResolvedListing` type and set `sscatId: Number(ss.subsubcategory_id)`; keep (or drop) the parent `scatId` pin; **remove `noteWithin`**; highlight the sub-subcategory in `subNav`.
- **`lib/app-search.ts` `appSearch()` (~74):** add `sscat_id: args.sscatId || undefined` to the query; add `sscatId` to `AppSearchArgs`.
- **The caller that maps `ResolvedListing` → `AppSearchArgs`** (`components/CatalogView.tsx` / `app/product-category/[...slug]/page.tsx`): thread `sscatId` through.
- **`app/sitemap.ts` (~44):** add sub-subcategory URLs (nested `flatMap` over `Subsubcategories`), removing the "omitted until the `sscat_id` filter lands" exclusion.
- SSR/ISR, canonical URLs, `generateMetadata`, JSON-LD unchanged.

---

## 5. Test & rollout plan

### 5.1 Backend tests
- **Flag OFF = byte-identical:** `api-app-search?scat_id=2` and `…&sscat_id=1` → identical `total` (77) and identical first-page ids. (Reproduces the investigation's 77 == 77.)
- **Flag ON, strict subset:** `…?scat_id=X&sscat_id=Y` `total` ≤ `…?scat_id=X` `total`, and every returned id also appears under `scat_id=X`.
- **Zero / missing / non-numeric `sscat_id`** → identical to no `sscat_id`.
- **Unknown id** → `status:true`, empty items, no error.
- **Facets / sort / paging** unchanged with `sscat_id` applied.
- **Outage guard:** with the attribute NOT yet filterable, confirm flag-ON would error (justifies §2.5 ordering) — assert on staging *before* the reindex that flipping is refused/avoided by procedure.

### 5.2 Indexer / Meili verification (post-reindex, pre-flip)
- `GET …/settings/filterable-attributes` includes `sscat_id`.
- `GET …/documents?limit=1` shows `sscat_id` populated (non-zero for a product that has one).
- `POST …/search {filter:"sscat_id = <real id>"}` returns a non-empty, correct subset; `numberOfDocuments` ≈ 9,386 (no doc loss).
- `app_terms` untouched (`ONLY=products`).

### 5.3 Website tests (vitest, lib-level)
- `resolveListing` returns `sscatId` (not just the parent `scatId`) for a 3rd-level slug; `appSearch` includes `sscat_id`; no `noteWithin` on 3rd-level; `sitemap` includes sub-subcategory URLs; cat/subcat resolution unchanged.

### 5.4 Rollout sequence (staging → prod), each gated on the prior
1. **Indexer PR** (field + filterable) → merge → **reindex staging `app_products`** (`ONLY=products`, low traffic) → verify §5.2.
2. **Backend `Search.php`** flagged change → deploy staging, **flag OFF** → prove §5.1 flag-off byte-identical.
3. **Flip `app_search_sscat` ON (staging)** → prove §5.1 flag-on subset.
4. **Website app PR** → deploy staging → prove §5.3 + live 3rd-level page narrows correctly.
5. **Production**, same order: reindex `prod_app_products` via the **build→validate→promote** scripts (`build_app_search_index.mjs` with prod_ env → `validate_prod_app_search.mjs` → `promote_prod_app_search.mjs`) to avoid a live search gap; deploy backend flag-off; flip; deploy website. (Website prod deploy is **manual** — CI auto-deploy is still broken and on hold.)

### 5.5 Rollback strategy
- Backend: flip `app_search_sscat` → 0 (instant). The extra filterable attribute is harmless when unused; no reindex needed to roll back.
- Website: redeploy the prior image (immutable tag; rollback preserved per existing practice).
- Indexer: the added field/attribute is additive and safe to leave; if ever reverted, drop `'sscat_id'` from settings and re-run.

---

## 6. Unresolved dependencies
1. **Production reindex procedure & credentials.** The `prod_`-targeted scripts exist (`build`/`validate`/`promote_prod_app_search.mjs`) but running them needs `MEILI_ADMIN_KEY` for prod and a confirmed low-traffic window + who executes. No change is proposed to how keys are held; this is an execution detail to settle at prod-rollout approval, not a blocker for staging.
2. **`ResolvedListing` type extension** (`sscatId`) and the exact `CatalogView`/page thread — trivial, confirmed at implementation time.
3. **CI auto-deploy (website)** remains broken/on-hold → website legs deploy manually (unchanged from current practice).

*(No unresolved Meili questions remain — schema, filterability, document contents, and reindex necessity are all answered in §1.)*

## 7. Risks
- **Flag-on before reindex → full search outage** (§2.5). Mitigation: strict ordering; verify `sscat_id` filterable before any flip.
- **Destructive in-place reindex degrades search during the run** (§3). Mitigation: low-traffic window on staging; build→validate→promote on prod.
- **`sscat_id`/`scat_id` parent mismatch → empty listing.** Correct behaviour; the website always posts a consistent pair.
- **Over-privileged runtime key** (admin-capable, used for search). Pre-existing; **out of C1 scope** — flagged for a separate hardening task, not changed here.
- **APCu flag-cache key unscoped** (`migration/CLAUDE.md`): harmless today (APCu not installed on php7.1); unchanged.

## 8. Recommended execution sequence (one line)
Indexer field+filterable PR → **reindex staging** → backend flagged PR (flag OFF, prove byte-identical) → **flip ON staging** (prove subset) → website app PR → prove end-to-end → **repeat on prod via build→validate→promote**, each step gated on evidence.

## Evidence index
- Meili (staging, read-only): `GET app_products/settings/filterable-attributes`, `/documents?limit=1`, `/stats`, `POST /search` filter probes (scat_id ✓, sscat_id ✗).
- Indexer: `scripts/app-search/build_app_search_index.mjs` — `toDoc` (~96–110), `filterableAttributes` (~164), `replaceIndex` (~144), env guards (~15–45).
- Backend (staging `…/modules/react-api/controllers/Search.php`): `hasIdFilter()` (~152), `filters()` (~159–173), `enabled()`/flag pattern (~196), `meili()` null-on-non-200 (~208–226). Data source id present: react-api `Product.php:211` (`fields=index` SELECTs `p.sscat_id`).
- Website: `lib/catalog.ts` resolveListing (~305–328), `lib/app-search.ts` appSearch (~69–82), `app/sitemap.ts` (~41–50).
- Contract: `migration/CLAUDE.md` deploy contract (18–37), feature flags (61–66).
