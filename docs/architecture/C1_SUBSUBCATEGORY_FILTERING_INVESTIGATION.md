# C1 — Sub-Subcategory (3rd-level) Product Filtering: Investigation

**Type:** Evidence-only investigation. No code/API/Meili/deploy changes made.
**Date:** 2026-12-07.
**Baselines:** website `main` @ `54b1631` · staging image `sha-54b1631` @ `sha256:f288abe4…` (verified running) · New App ref `4f408f7` · governing doc `migration/CLAUDE.md`.

## 1. Root cause (proven)
Selecting a sub-subcategory shows the **parent subcategory's** products because the product-listing endpoint the website (and the New App) use — the Meili-backed **`api-app-search`** — has **no `sscat_id` parameter**. It accepts only `cat_id` / `scat_id` / `brand_id` as id filters, and silently ignores anything else.

**Backend source** (`modules/react-api/controllers/Search.php`, staging):
- `filters()` builds the Meili filter from **`cat_id`, `scat_id`, `brand_id`** only (≈ line 162); `hasFilter()` checks the same three (≈ line 154); the method is commented *"Only filters the index actually supports; anything else is ignored."* (≈ line 151).

**Live proof** (staging `https://mrtechnobaba.co.in`):
```
GET api-app-search?mode=search&scat_id=2                  → total = 77
GET api-app-search?mode=search&scat_id=2&sscat_id=1       → total = 77
GET api-app-search?mode=search&scat_id=2&sscat_id=999999  → total = 77   ⇒ sscat_id IGNORED
```

The **website behaves correctly and honestly** about this — it is not a client bug:
- `lib/catalog.ts` `resolveListing()` resolves a 3rd-level slug but pins the listing to the **parent `scatId`** (line 312), keeps the `sscat_slug` Meili fragment only for the feed/sitemap path (`ResolvedListing.filter`, line 213), and sets `noteWithin` — *"Showing all of <subcategory> — '<subsubcategory>' is a finer category we're adding dedicated filtering for soon."* (line 328).
- `lib/app-search.ts` `appSearch()` sends only `cat_id`/`scat_id`/`brand_id` (lines 74-76). The sub-subcategory id is deliberately never sent because the endpoint can't use it.
- `app/sitemap.ts:41` omits sub-subcategory URLs "until the `sscat_id` backend filter lands".

**Where the id is "lost":** nowhere accidental — it is intentionally dropped at `resolveListing` (pinned to the parent) and never added to the request, because the API contract has no slot for it.

## 2. Backend capability check — `api-app-search`
| Question | Answer | Evidence |
|---|---|---|
| Is `sscat_id` accepted? | **No** | `Search.php::filters()` reads only cat_id/scat_id/brand_id |
| Is it validated/used in the query? | **No** — silently ignored | line 151 comment + live test (77 == 77) |
| Does the data exist? | **Yes** | `akt_product_tbl.sscat_id` + `akt_subsubcategory_tbl` (Product.php:211/214) |
| Is `sscat_id` a **filterable** Meili attribute on `products`? | **Unconfirmed** | the configured key (`config/instant_search.php`) is a *search-scoped* key; reading `settings/filterable-attributes` needs the master key. `cat_id/scat_id/brand_id` ARE filterable (api-app-search filters on them); whether the indexer also writes a filterable `sscat_id` was not verifiable read-only. |
| Can it combine cat+subcat+subsub filters? | **Not today** | only cat/scat/brand are ANDed; adding sscat would AND identically |
| Pagination/sort/facets compatible with an added sscat filter? | **Yes** | sscat_id would AND into the same Meili filter as scat_id; paging/sort/facets are orthogonal |

> Note (per the brief): a field being present/filterable in Meili would **not** by itself make `api-app-search` honour it — the controller must read the param. It currently does not.

## 3. An existing alternative capability (SQL, not Meili)
A **separate** endpoint already filters by sub-subcategory: **`api-products`** → `react-api/Product/productslist` (`routes.php:105`), method `productslist_post()`:
```
}elseif($type == 'subsubcategory'){ $condition .= "sscat_id = $id"; }   // Product.php ≈ line 296
```
It is a legacy, **SQL-based** listing (direct `akt_product_tbl` query with sort + paging) — **no Meili, no facets**, different response shape, and it is the shared legacy product-listing endpoint.

## 4. New App comparison
The New App does **not** support third-level taxonomy at all:
- `src/api/domain/catalog.ts`: `CategoryTree = { category, subcategories[] }` — **two levels only**; no sub-subcategory type anywhere in `src/api` or `src/features/catalog`.
- `src/api/legacy/search.ts` `SearchQuery` = `{ q, catId, scatId, brandId, page, brand[], category[], inStock, sort }` — **no `sscat_id`**.
- `CategoryBrowseScreen` pins the grid by `scatId` (subcategory) or a `catId` fallback; never a 3rd level.

⇒ There is **no New-App behaviour to match** for 3rd-level filtering. The website already **exceeds** the New App (it renders 3rd-level breadcrumbs + canonical URLs). The honest "parent-scoped" listing is the correct current state, not a regression.

## 5. Options & recommendation

**A. Website-only via `api-products` (SQL).** Route sub-subcategory pages to `api-products?type=subsubcategory&id=<sscat_id>`.
- *Pros:* no backend change; true 3rd-level filtering today.
- *Cons (significant):* splits the listing pipeline into two systems (Meili for cat/subcat, SQL for subsubcat) → **facets disappear** on 3rd-level pages, sort/relevance/paging semantics diverge, a second response adapter to maintain, DB load the Meili move was built to avoid, and it repurposes a shared revenue-critical legacy endpoint. Contradicts the migration's "one search system, one index" principle.

**B. Backend enhancement to `api-app-search` (recommended).** Add `sscat_id` as an id filter.
- *Backend scope:*
  1. `Search.php::filters()` — add `'sscat_id'` to the id-filter array (≈1 line), behind a new `akt_feature_flag_tbl` flag (`enabled=0`), per `migration/CLAUDE.md`. Flag-off is byte-identical.
  2. **Meili `products` index** — `sscat_id` must be written to each doc **and** be in `filterableAttributes`. If already present → confirm only. If not → update the indexer (`modules/product/controllers/Product.php`) + add to `filterableAttributes` + **reindex**. *(State unconfirmed — needs a master-key settings read.)*
- *Website scope (small, after the backend ships):* `resolveListing` sets a real `sscatId` pin for `subsubcategory` (instead of the parent `scatId`), `appSearch` sends `sscat_id`, drop `noteWithin`, add sub-subcategory URLs to `sitemap.ts`.
- *Backward compatibility:* additive + flagged; category/subcategory listings, facets, sort, paging unchanged; sscat_id simply ANDs into the existing Meili filter.

**Recommendation: Option B.** Option A is technically possible but regresses the search architecture (no facets, two pipelines, DB load, shared-endpoint risk), so **a backend API enhancement is required** to solve this correctly. It cannot be solved entirely within the website without that regression.

## 6. Would a backend deploy / index change be necessary?
**Yes.** A backend **code deploy** (`Search.php`, flagged) is required, and **very likely a Meili index settings change + reindex** (to make `sscat_id` filterable, unless the indexer already emits it as filterable — unconfirmed). Both are outside the website repo and governed by `migration/CLAUDE.md`.

## 7. Required regression tests (for the eventual implementation)
- **Backend:** flag-off byte-identical (no sscat_id read); with flag on, `api-app-search?scat_id=X&sscat_id=Y` returns a strict subset of `scat_id=X`; cat/subcat/brand listings unchanged; facets/sort/paging intact; unknown/0 `sscat_id` behaves safely.
- **Website:** `resolveListing` returns `sscatId` (not parent `scatId`) for a 3rd-level slug; `appSearch` includes `sscat_id`; `CatalogView` drops the "showing all of parent" note on 3rd-level pages; `sitemap.ts` includes sub-subcategory URLs; category/subcategory resolution unchanged.

## Evidence index
- Website: `lib/catalog.ts` (resolveListing 280-330; ResolvedListing 205-233), `lib/app-search.ts` (appSearch 69-96), `app/product-category/[...slug]/page.tsx:75`, `app/sitemap.ts:41`, `components/CatalogView.tsx:68`.
- Backend (staging `…/modules/react-api/controllers/`): `Search.php::filters()/hasFilter()` (≈151-169), `routes.php:103` (`api-app-search`), `routes.php:105` (`api-products`), `Product.php::productslist_post` (≈182, sscat_id filter ≈296), `Product.php:211/214` (sscat_id column + join).
- New App @4f408f7: `src/api/domain/catalog.ts`, `src/api/legacy/search.ts`, `src/features/catalog/CategoryBrowseScreen.tsx`.
- Live: `api-app-search` scat_id=2 → 77, unchanged by `sscat_id` (ignored).
