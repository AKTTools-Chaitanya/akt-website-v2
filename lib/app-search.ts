import { config } from './config';
import { withDealPrices } from './deal-prices';
import { toProduct } from './home';
import { priceView } from './price';
import type { SearchResult } from './search';

/**
 * Shared search adapter — the website calls the SAME `api-app-search` the New App uses (one search
 * system, one index, no second indexer). It returns the exact `SearchResult` shape `CatalogView`
 * already renders, so the whole listing/grid/facet/pagination UI is reused unchanged.
 *
 * The endpoint exposes exactly FOUR user-controlled dimensions — brand[], category[], in_stock and
 * sort (traced from nextGenApp/src/api/legacy/search.ts). It has no price/type/tag parameters, so we
 * never render a control that would silently filter only the page in hand. Listings pin by
 * cat_id / scat_id / brand_id. `total` is capped at Meilisearch's maxTotalHits (1000); facet counts
 * are exact over the full match set.
 */

/** CatalogParams.sort key → api-app-search `sort` value ('relevance' omits the param entirely). */
const SORT_TO_API: Record<string, string | undefined> = {
  relevance: undefined,
  lowtohigh: 'price_asc',
  hightolow: 'price_desc',
  discount: 'discount',
  newest: 'newest',
};

export interface AppSearchArgs {
  q?: string;
  page?: number;
  brands?: string[]; // facet value names (brand)
  categories?: string[]; // facet value names (category)
  instock?: boolean;
  sort?: string; // CatalogParams.sort key
  /** Listing pins (mutually exclusive with a user-typed query is fine; the endpoint ANDs them). */
  catId?: number;
  scatId?: number;
  brandId?: number;
}

/**
 * A search that could not RUN (flag off → 404 `disabled`, or Meili down → 503 `search_unavailable`)
 * is a FAILURE, not an empty result. The page turns this into a retryable error state so it never
 * shows "no products" for a search that never executed — matching the New App's `unavailable()`.
 */
export class SearchUnavailableError extends Error {
  constructor() {
    super('Search is temporarily unavailable.');
    this.name = 'SearchUnavailableError';
  }
}

function qs(params: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.append(k, String(v));
  return p.toString();
}

/** [{v,n}] facet array → the `{value: count}` distribution CatalogView consumes. */
function facetMap(arr: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(arr)) return out;
  for (const f of arr) {
    const v = (f as { v?: unknown }).v;
    const n = Number((f as { n?: unknown }).n);
    if (v != null && Number.isFinite(n)) out[String(v)] = n;
  }
  return out;
}

export async function appSearch(args: AppSearchArgs): Promise<SearchResult> {
  const path = `api-app-search?${qs({
    mode: 'search',
    q: args.q || '',
    page: args.page && args.page > 1 ? args.page : undefined,
    cat_id: args.catId || undefined,
    scat_id: args.scatId || undefined,
    brand_id: args.brandId || undefined,
    brand: args.brands?.length ? args.brands.join('|') : undefined,
    category: args.categories?.length ? args.categories.join('|') : undefined,
    in_stock: args.instock ? 1 : undefined,
    sort: SORT_TO_API[args.sort ?? 'relevance'],
  })}`;

  let json: { status?: boolean; data?: Record<string, unknown> };
  try {
    // 60s fetch cache de-dupes identical queries (perf) while the shared index itself refreshes
    // every 15 min, so added staleness is negligible.
    const res = await fetch(`${config.apiBase}/${path}`, { next: { revalidate: 60 } });
    if (!res.ok) throw new SearchUnavailableError();
    json = await res.json();
  } catch (err) {
    if (err instanceof SearchUnavailableError) throw err;
    console.error(`[app-search] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new SearchUnavailableError();
  }
  if (!json?.status) throw new SearchUnavailableError();

  const data = (json.data ?? {}) as Record<string, unknown>;
  const rawItems = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  // During a deal the index holds the MRP as the price, so a deal product arrives with no discount.
  const hits = await withDealPrices(
    rawItems.map(toProduct).filter((p) => p.pro_url && Number(p.pro_id)),
    (p) => !priceView(p).onSale,
  );
  const facets = (data.facets ?? {}) as Record<string, unknown>;

  return {
    hits,
    total: Number(data.total ?? hits.length),
    page: Number(data.page ?? args.page ?? 1),
    totalPages: Number(data.pages ?? 1),
    facets: {
      brand_name: facetMap(facets.brand),
      cat_name: facetMap(facets.category),
      in_stock: facetMap(facets.in_stock),
    },
    query: args.q ?? '',
  };
}

export interface Suggestion {
  label: string;
  image?: string;
  /** Where a tap goes. Product suggestions carry only an id on the shared endpoint and the website
   *  routes products by slug, so a suggestion resolves to its search results rather than the PDP. */
  href: string;
}

/** Autocomplete via the shared term index (`mode=suggest`). A failure yields [] — a dropdown is an
 *  enhancement, never a blocking error; the field still submits to /search. */
export async function appSuggest(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  try {
    const res = await fetch(`${config.apiBase}/api-app-search?${qs({ mode: 'suggest', q: term })}`, {
      signal,
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const json: { status?: boolean; data?: { suggestions?: unknown[] } } = await res.json();
    if (!json?.status) return [];
    const rows = Array.isArray(json.data?.suggestions) ? json.data!.suggestions! : [];
    return rows
      .map((r) => {
        const row = r as { label?: unknown; image?: unknown };
        const label = String(row.label ?? '');
        return { label, image: row.image ? String(row.image) : undefined, href: `/search?q=${encodeURIComponent(label)}` };
      })
      .filter((s) => s.label)
      .slice(0, 8);
  } catch {
    return [];
  }
}
