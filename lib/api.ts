import { config } from './config';
import type { ApiEnvelope, Product, ProductDetailData, HomeData } from './types';

/**
 * Thin client over the EXISTING react-api. It only READS/POSTS to endpoints the mobile app
 * already uses — no business logic is reimplemented here. Called server-side (SSR) for public
 * content, so it's fast and SEO-friendly.
 *
 * The react-api routes (config/routes.php) map friendly paths → REST methods, e.g.
 *   api-product-detail → react-api/Product/productdetail  (a *_post method → POST)
 */
/**
 * Endpoints that only SELECT (safe to hit against PROD read-only). ANYTHING not in this set is
 * treated as a write and BLOCKED when config.readOnly is on — so pointing V2 at prod for catalog
 * development can never create a cart/order/account or send an OTP SMS on production.
 */
const READ_ONLY_ENDPOINTS = new Set<string>([
  'api-product-detail',
  'api-products',
  'api-home',
  'api-brands',
  'api-categories',
  'api-categories-relationship',
  'api-sub-categories',
  'api-category-subcategories',
  'api-subcategory-products',
  'api-global-search',
  'api-coupon-codes',
  'api-product-review',
  'api-about-us',
  'api-privacy-policy',
  'api-return-policy',
  'api-terms-conditions',
  'api-shipping-payment-policy',
]);

async function apiPost<T>(
  path: string,
  body: Record<string, unknown>,
  opts: { token?: string; revalidate?: number; timeoutMs?: number } = {}
): Promise<ApiEnvelope<T>> {
  if (config.readOnly && !READ_ONLY_ENDPOINTS.has(path)) {
    throw new Error(
      `[read-only guard] Blocked write endpoint "${path}" — API_READ_ONLY is on (pointing at prod). ` +
        `Switch API_BASE_URL to staging before building cart/checkout/auth flows.`
    );
  }

  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }

  const res = await fetch(`${config.apiBase}/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // RAW token, NO "Bearer" — the react-api matches the Authorization header verbatim.
      ...(opts.token ? { Authorization: opts.token } : {}),
    },
    body: form.toString(),
    // ISR-style caching for public content; auth calls pass revalidate: 0.
    next: { revalidate: opts.revalidate ?? 60 },
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
  });

  if (!res.ok) {
    return { status: false, message: `Upstream ${res.status}` };
  }
  return (await res.json()) as ApiEnvelope<T>;
}

/** Home page payload (banners, categories, product rails, brands). Public — no token needed. */
export async function getHome(): Promise<HomeData | null> {
  const r = await apiPost<HomeData>('api-home', {});
  return r.status && r.data ? r.data : null;
}

/** The address as the catalogue stores it; a malformed `%` is left as it came. */
function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/** Product detail by slug (pro_url). Public — no token needed.
 *  null ONLY when the backend says the product does not exist: the page then answers 404 and Google drops it.
 *  Any other failure throws (a 500, which Google retries), so an outage can never delist live products. */
export async function getProductBySlug(slug: string): Promise<ProductDetailData | null> {
  // Next passes the address still encoded, so a live product such as `57=6m-ic` arrives as `57%3D6m-ic`.
  const body = { slug: decodeSlug(slug) };
  const missing = (r: ApiEnvelope<ProductDetailData>) => !(r.status && r.data) && /not found/i.test(r.message ?? '');
  let r = await apiPost<ProductDetailData>('api-product-detail', body);
  // A cached "not found" can outlive the product's return, so confirm it with a fresh lookup.
  if (missing(r)) r = await apiPost<ProductDetailData>('api-product-detail', body, { revalidate: 0 });
  if (r.status && r.data) return r.data;
  if (missing(r)) return null;
  throw new Error(`Product lookup failed: ${r.message || 'no reason given'}`);
}

/** Product list (home/category/search reuse). type = all | brand | category | subcategory. */
export async function getProducts(params: {
  type?: string;
  id?: string | number;
  sort_type?: string;
  page?: number;
  limit?: number;
}): Promise<Product[]> {
  const r = await apiPost<{ products?: Product[] } | Product[]>('api-products', {
    type: params.type ?? 'all',
    ...params,
  });
  if (!r.status || !r.data) return [];
  const d = r.data as any;
  return Array.isArray(d) ? d : (d.products ?? d.product ?? []);
}

/** Current catalogue rows for a set of product ids, in the order asked for — powers the Recently
 *  Viewed rail. `type=ids` + `fields=index` is the lean column list the search indexer uses (no
 *  descriptions). Prices/stock are the server's current ones — the device only ever stores ids, so a
 *  remembered price can never be shown stale. Public (read-only), so it is safe even against prod. */
export async function getProductsByIds(ids: number[]): Promise<Product[]> {
  const clean = ids.filter((n) => Number.isInteger(n) && n > 0);
  if (!clean.length) return [];
  const r = await apiPost<{ products?: Product[] } | Product[]>(
    'api-products',
    { type: 'ids', ids: clean.join(','), include_oos: 1, limit: clean.length, fields: 'index' },
    { revalidate: 60 },
  );
  if (!r.status || !r.data) return [];
  const d = r.data as any;
  const rows: Product[] = Array.isArray(d) ? d : (d.products ?? d.product ?? []);
  // Re-impose the requested order (device's most-recent-first), don't trust the response order.
  const byId = new Map(rows.map((p) => [Number(p.pro_id ?? (p as any).id), p]));
  return clean.map((id) => byId.get(id)).filter((p): p is Product => !!p);
}

/** One page of a full list (Hot Selling, Back in Stock, New Arrivals, Deals): the same call the New App makes.
 *  The answer must name the list. A server with the lists switched off answers with the whole catalogue
 *  instead, which must never be shown as "Hot Selling". Null = it answered without this list or page;
 *  undefined = it did not answer in time. */
export async function getCatalogueList(q: { type: string; group?: string; page: number; limit: number }): Promise<{ products: Product[]; total: number } | null | undefined> {
  try {
    const r = await apiPost<{ products?: Product[] }>('api-products', { ...q, fields: 'index' }, { revalidate: 300, timeoutMs: 5000 });
    const { list, pagination } = r as { list?: string; pagination?: { total_records?: number | string } };
    const total = Number(pagination?.total_records);
    if (!r.status || list !== q.type || !r.data?.products?.length || !total) return null;
    return { products: r.data.products, total };
  } catch (err) {
    console.error(`[api] list ${q.type}/${q.group ?? ''} failed:`, err instanceof Error ? err.message : err);
    return undefined;
  }
}

/* Auth (OTP) lives in `lib/auth-api.ts` — the single central server-side auth client that knows the
   raw-token header contract and the OTP/email-gate flow. Do not add auth calls here. */
