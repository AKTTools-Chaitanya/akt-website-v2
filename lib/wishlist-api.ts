import { config } from './config';
import type { Product } from './types';

/**
 * Server-side WISHLIST client over the shared New-App react-api (ported from the New App source of
 * truth, src/api/legacy/wishlist.ts @ release/akt-v53-five-workstreams 4f408f7). No new API, no new
 * table, no catalogue round-trip — list rows are FULL product rows.
 *
 * CONTRACT (verified from New-App source + a live staging read 2026-12-05):
 *   api-get-wishlist    POST {user_id, device_id}   + raw token  → {wishlists:{wishlists:[productRow], total_wishlist}}
 *   api-add-wishlist    POST {product_id, device_id}+ raw token  → {status, message}
 *   api-delete-wishlist POST {product_id, device_id}+ raw token  → {status, message}  (keys on product_id, NOT wishlist_id)
 *
 * MONEY/OWNERSHIP INVARIANTS (do not "simplify"):
 *   - Identity is the TOKEN owner (AKT-IDOR). user_id is sent on list for validation but IGNORED by the
 *     backend; add/remove send no user_id at all — both are token-bound.
 *   - Add and remove are SEPARATE endpoints keyed on product_id; the "toggle" is built client-side.
 *   - The list response is DOUBLE-NESTED: the rows live at `wishlists.wishlists` (top level, not `data`).
 *   - The server enforces the item cap and refuses duplicates; its message is surfaced VERBATIM — the
 *     cap number is never hardcoded here.
 *   - `cashfree_payment_session_id`-style secrets do not apply; `wishlist_id` on a row is never used.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};

export class WishlistUnavailableError extends Error {
  constructor(message = 'Your wishlist is temporarily unavailable.') {
    super(message);
    this.name = 'WishlistUnavailableError';
  }
}

/** HTTP-200-always with a `status` boolean. These "no rows" messages are empty, not failures. */
const EMPTY_MESSAGES = /no items in the wishlist|records not found|no records/i;

async function call(
  path: string,
  body: Record<string, string | number | undefined>,
  opts: { token?: string; auth?: boolean } = {},
): Promise<{ status: boolean; message: string; raw: Record<string, unknown> }> {
  // api-get-wishlist is a read; add/delete are writes (blocked against a read-only/prod target).
  if (config.readOnly && (path === 'api-add-wishlist' || path === 'api-delete-wishlist')) {
    throw new Error(`[read-only guard] Blocked wishlist write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (opts.auth !== false && opts.token) headers.Authorization = opts.token; // RAW — no "Bearer"
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== '') form.append(k, String(v));

  let json: { status?: unknown; message?: unknown };
  try {
    const res = await fetch(`${config.apiBase}/${path}`, { method: 'POST', headers, body: form.toString(), cache: 'no-store' });
    json = await res.json();
  } catch (err) {
    console.error(`[wishlist-api] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new WishlistUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const raw = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  return { status: json?.status === true, message, raw };
}

/** A wishlist row is a full akt_product_tbl row. Map the lean fields ProductCard/priceView need. */
export function toWishlistProduct(row: Record<string, unknown>): Product | null {
  const pid = num(row.pro_id ?? row.product_id ?? row.id);
  if (!pid) return null;
  const minOrder = num(row.min_order ?? row.product_min_order);
  return {
    pro_id: pid,
    pro_name: str(row.pro_name),
    pro_url: str(row.pro_url),
    pro_image: str(row.pro_image),
    pro_actual_price: num(row.pro_actual_price),
    pro_discounted_price: num(row.pro_discounted_price),
    ...(num(row.campaign_price) > 0 ? { campaign_price: num(row.campaign_price) } : {}),
    qty: num(row.qty),
    ...(minOrder > 1 ? { min_order: minOrder, jump: num(row.jump_value) || undefined } : {}),
  } as Product;
}

/**
 * api-get-wishlist — the token owner's saved products (full rows; no pagination). A row that fails to
 * map is dropped (one changed product must not blank the whole list). Empty message → [].
 */
export async function getWishlist(token: string, userId: number | string, deviceId: string): Promise<Product[]> {
  const r = await call('api-get-wishlist', { user_id: userId, device_id: deviceId }, { token });
  if (!r.status) {
    if (EMPTY_MESSAGES.test(r.message)) return [];
    throw new WishlistUnavailableError(r.message || undefined);
  }
  const outer = r.raw.wishlists as { wishlists?: unknown } | undefined; // DOUBLE-NESTED on the wire
  const rows = Array.isArray(outer?.wishlists) ? (outer!.wishlists as Record<string, unknown>[]) : [];
  return rows.map((x) => toWishlistProduct(x)).filter((p): p is Product => p !== null);
}

/** api-add-wallet's sibling: add a product. Backend refuses duplicates + the cap; message is verbatim. */
export async function addWishlist(token: string, deviceId: string, productId: number): Promise<{ ok: boolean; message?: string }> {
  const r = await call('api-add-wishlist', { product_id: productId, device_id: deviceId }, { token });
  return { ok: r.status, message: r.message || undefined };
}

/** Remove a product (keys on product_id). A refusal surfaces the server message verbatim so the client
 *  rolls back the optimistic removal (New App parity — a failed delete reappears). */
export async function removeWishlist(token: string, deviceId: string, productId: number): Promise<{ ok: boolean; message?: string }> {
  const r = await call('api-delete-wishlist', { product_id: productId, device_id: deviceId }, { token });
  return { ok: r.status, message: r.message || undefined };
}
