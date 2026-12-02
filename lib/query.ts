/** Parse/serialize catalog listing & search URL params for the shared `api-app-search` adapter. */

export interface CatalogParams {
  q: string;
  brands: string[]; // brand facet values (multi-select)
  categories: string[]; // category facet values (multi-select)
  instock: boolean;
  sort: string; // SORT_OPTIONS key
  page: number;
}

type SP = Record<string, string | string[] | undefined>;

/**
 * True when the request carries no query and no brand/category/in-stock refinement — a bare "browse
 * the store" intent (incl. `?sort=…`-only links). The shared `api-app-search` has no unfiltered
 * placeholder search, so such a request can only ever render "No products found"; the search page
 * redirects these to the category directory instead (ED-1). `sort` alone is intentionally NOT a
 * qualifying refinement, since an empty query with a sort still returns nothing.
 */
export function isEmptyBrowse(p: CatalogParams): boolean {
  return !p.q && p.brands.length === 0 && p.categories.length === 0 && !p.instock;
}

export function parseCatalogParams(sp: SP): CatalogParams {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  const brandRaw = one('brand');
  const catRaw = one('category');
  return {
    q: one('q'),
    brands: brandRaw ? brandRaw.split(',').filter(Boolean) : [],
    categories: catRaw ? catRaw.split(',').filter(Boolean) : [],
    instock: one('instock') === '1',
    sort: one('sort') || 'relevance',
    page: Math.max(1, parseInt(one('page') || '1', 10) || 1),
  };
}

/** True when the user has narrowed a listing (any facet, sort, or page beyond the first). Drives the
 *  noindex decision so the thousands of filter permutations never become low-value indexed URLs. */
export function hasActiveRefinement(p: CatalogParams): boolean {
  return p.brands.length > 0 || p.categories.length > 0 || p.instock || p.page > 1 || (p.sort !== '' && p.sort !== 'relevance');
}

export function catalogHref(basePath: string, p: CatalogParams, changes: Partial<CatalogParams>): string {
  const m = { ...p, ...changes };
  const usp = new URLSearchParams();
  if (m.q) usp.set('q', m.q);
  if (m.brands.length) usp.set('brand', m.brands.join(','));
  if (m.categories.length) usp.set('category', m.categories.join(','));
  if (m.instock) usp.set('instock', '1');
  if (m.sort && m.sort !== 'relevance') usp.set('sort', m.sort);
  if (m.page > 1) usp.set('page', String(m.page));
  const qs = usp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** The cleared state shared by "Clear all" / empty-state links (keeps q + sort, drops facets + page). */
export const CLEARED_FILTERS: Partial<CatalogParams> = { brands: [], categories: [], instock: false, page: 1 };

/** Toggle a brand facet value and reset to page 1. */
export function toggleBrand(p: CatalogParams, brand: string): CatalogParams {
  const has = p.brands.includes(brand);
  return { ...p, brands: has ? p.brands.filter((b) => b !== brand) : [...p.brands, brand], page: 1 };
}

/** Toggle a category facet value and reset to page 1. */
export function toggleCategory(p: CatalogParams, category: string): CatalogParams {
  const has = p.categories.includes(category);
  return { ...p, categories: has ? p.categories.filter((c) => c !== category) : [...p.categories, category], page: 1 };
}
