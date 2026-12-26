import { MeiliSearch } from 'meilisearch';
import type { Product } from './types';

/**
 * Meilisearch powers V2 search AND category/brand listing (listing = a filtered search).
 * The PHP react-api is never touched — a read-only indexer (scripts/reindex.mjs) mirrors the
 * catalog into Meili. Queries run server-side (SSR), so the admin/search keys never hit the browser.
 */
export const PRODUCTS_INDEX = 'products';

const HOST = process.env.MEILI_HOST ?? 'http://127.0.0.1:7700';

export function meiliClient(admin = false): MeiliSearch {
  const apiKey = admin
    ? process.env.MEILI_ADMIN_KEY
    : process.env.MEILI_SEARCH_KEY ?? process.env.MEILI_ADMIN_KEY;
  // Without no-store, Next keeps the answers and the sitemap and feed are rebuilt from old data.
  return new MeiliSearch({ host: HOST, apiKey, requestConfig: { cache: 'no-store' }, timeout: 10_000 });
}

/**
 * A Meili product document. Keeps the raw `pro_*` fields so <ProductCard> renders unchanged,
 * plus normalized fields (price/in_stock/slugs) for filtering, faceting and sorting.
 */
export interface ProductDoc extends Product {
  id: number;
  brand_name?: string;
  brand_slug?: string;
  cat_name?: string;
  cat_slug?: string;
  scat_name?: string;
  scat_slug?: string;
  price: number;
  mrp: number;
  discount_pct: number;
  in_stock: boolean;
  created_ts: number;
}

export interface SearchArgs {
  q?: string;
  page?: number;
  hitsPerPage?: number;
  filter?: string | string[];
  sort?: string[];
  facets?: string[];
}

export interface SearchResult {
  hits: Product[];
  total: number;
  page: number;
  totalPages: number;
  facets: Record<string, Record<string, number>>;
  query: string;
}

export const DEFAULT_FACETS = ['brand_name', 'cat_name', 'in_stock'];

/** Sort options exposed in the UI → Meili sort expressions. */
export const SORT_OPTIONS: { key: string; label: string; sort?: string[] }[] = [
  { key: 'relevance', label: 'Relevance' },
  { key: 'lowtohigh', label: 'Price: low to high', sort: ['price:asc'] },
  { key: 'hightolow', label: 'Price: high to low', sort: ['price:desc'] },
  { key: 'discount', label: 'Discount', sort: ['discount_pct:desc'] },
  { key: 'newest', label: 'Newest', sort: ['created_ts:desc'] },
];

export async function searchProducts(args: SearchArgs): Promise<SearchResult> {
  const index = meiliClient().index<ProductDoc>(PRODUCTS_INDEX);
  const res = await index.search(args.q ?? '', {
    page: args.page ?? 1,
    hitsPerPage: args.hitsPerPage ?? 24,
    filter: args.filter,
    sort: args.sort,
    facets: args.facets ?? DEFAULT_FACETS,
  });
  return {
    hits: res.hits as ProductDoc[],
    total: (res as any).totalHits ?? res.hits.length,
    page: (res as any).page ?? 1,
    totalPages: (res as any).totalPages ?? 1,
    facets: (res as any).facetDistribution ?? {},
    query: args.q ?? '',
  };
}

export function sortFromKey(key?: string): string[] | undefined {
  return SORT_OPTIONS.find((o) => o.key === key)?.sort;
}

/** A product shaped for the Google Merchant feed (only the attributes the feed needs). */
export interface FeedProduct {
  pro_id: number | string;
  pro_name: string;
  pro_url: string;
  pro_image: string;
  pro_short_description?: string;
  pro_description?: string;
  pro_actual_price: string | number;
  pro_discounted_price: string | number;
  campaign_price?: string | number;
  qty?: string | number;
  min_order?: string | number;
  brand_name?: string;
  cat_name?: string;
}

// The client's own limit covers only the start of each answer, so the whole read has one too.
const READ_ALL_MS = 20_000;

/** Every document in the index, or an error: a short list would tell Google the missing products are gone. */
async function allDocuments(fields: string[]): Promise<any[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Search index took too long')), READ_ALL_MS);
  });
  try {
    return await Promise.race([readAll(fields), limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function readAll(fields: string[]): Promise<any[]> {
  const index = meiliClient().index<ProductDoc>(PRODUCTS_INDEX);
  const out: any[] = [];
  const limit = 1000;
  for (let offset = 0; offset < 50000; offset += limit) {
    const { results, total } = await index.getDocuments({ fields: fields as any, limit, offset });
    out.push(...results);
    if (out.length >= total) {
      // A repeated product means the index was replaced halfway through, so others are missing.
      if (new Set(out.map((r) => r.pro_id)).size < out.length) throw new Error('Search index changed while being read');
      return out;
    }
    if (results.length < limit) break;
  }
  throw new Error(`Search index returned only ${out.length} products`);
}

/** All products (feed fields) from the Meili index — powers the Google Shopping feed. */
export async function getAllProductsForFeed(): Promise<FeedProduct[]> {
  const rows = await allDocuments([
    'pro_id', 'pro_name', 'pro_url', 'pro_image', 'pro_short_description', 'pro_description',
    'pro_actual_price', 'pro_discounted_price', 'campaign_price', 'qty', 'min_order', 'brand_name', 'cat_name',
  ]);
  return rows.filter((r) => r.pro_url && r.pro_name);
}

/** All product slugs from the Meili index — feeds the XML sitemap. */
export async function getAllProductSlugs(): Promise<string[]> {
  return (await allDocuments(['pro_id', 'pro_url'])).map((r) => r.pro_url).filter(Boolean);
}
