import { config, bench } from './config';
import { firstImage } from './price';
import type { CartSummary, CartLine } from './cart-types';

/**
 * Shared-cart adapter — the website cart on the EXISTING New-App cart APIs (one shared backend),
 * reached through the BFF. It REPLACES the storefront_v2 cart dependency for cart read + mutation.
 *
 * Endpoints (contract: docs/architecture/cart-checkout-backend-contract-verification-2026-11-30.md):
 *   api-get-cart         POST device_id [+ Bearer]   (optional auth — guest via device_id)
 *   api-add-to-cart      POST product_id, quantity, device_id
 *   api-update-cart-item POST product_id, quantity, type=add|minus, device_id
 *   api-remove-cart-item POST product_id, device_id
 *
 * The backend is AUTHORITATIVE for every figure (price, discount, stock, GST, subtotal, grand total,
 * MOQ). This adapter trusts no client money — it only forwards product_id + quantity + the device id
 * and renders whatever the server returns, mapped into the `CartSummary` the existing UI consumes.
 *
 * Amounts: the shared API returns RUPEES; the UI consumes paise — converted here (×100, rounded).
 */

const LOW_STOCK = bench.lowStockThreshold ?? 5;

/** A cart operation that could not RUN (backend/network failure) — retryable, distinct from empty. */
export class CartUnavailableError extends Error {
  constructor() {
    super('Your cart is temporarily unavailable.');
    this.name = 'CartUnavailableError';
  }
}

/**
 * The backend RAN the operation and REFUSED it for a business reason — out of stock, max order,
 * minimum order value, etc. It carries the server's own wording (`{status:false, message}`), which
 * the UI shows verbatim, because the legacy API gives no code to switch on. Distinct from
 * `CartUnavailableError` (a technical failure): a refusal is not retryable and is not a bug — the
 * customer must see *why*, and a stale-index "Add" must stop inviting a second tap.
 */
export class CartRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CartRejectedError';
  }
}

/** The API answers status:false for an EMPTY cart ("No items in the cart.") and for clearing an
 *  already-empty cart ("Cart items not found.") — both are success, not failures. */
const EMPTY_MESSAGES = /no items in the cart|cart is empty|cart items? not found|records not found/i;

function form(params: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.append(k, String(v));
  return p.toString();
}

async function call(
  path: string,
  params: Record<string, string | number | undefined>,
  token?: string,
): Promise<{ status: boolean; data: Record<string, unknown>; message: string }> {
  let json: { status?: boolean; data?: unknown; message?: unknown };
  try {
    const res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        // RAW token (NO "Bearer"): the backend matches the Authorization header verbatim against
        // app_access_token. When present + valid → the account (email-keyed) cart; absent/invalid →
        // the guest device cart. The BFF only forwards a token it has validated (see /api/cart).
        ...(token ? { Authorization: token } : {}),
      },
      body: form(params),
      cache: 'no-store',
    });
    json = await res.json();
  } catch (err) {
    console.error(`[shared-cart] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new CartUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const data = (json?.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  return { status: json?.status === true, data, message };
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const paise = (rupees: unknown): number => Math.round(num(rupees) * 100);

function toLine(it: Record<string, unknown>): CartLine | null {
  const pid = num(it.product_id);
  if (!pid) return null;
  const qty = num(it.cart_qty);
  const unit = paise(it.product_price);
  const available = num(it.product_qty); // live stock
  const mrp = it.product_actual_price != null ? paise(it.product_actual_price) : unit;
  return {
    pid,
    parent_id: num(it.cart_parent_id),
    qty,
    name: String(it.product_name ?? ''),
    slug: String(it.product_url ?? ''),
    image: firstImage(String(it.product_image ?? '')),
    unit_paise: unit,
    mrp_paise: mrp >= unit ? mrp : unit,
    line_total_paise: it.product_total != null ? paise(it.product_total) : unit * qty,
    line_gst_paise: paise(it.product_gst),
    available,
    in_stock: available > 0,
    low_stock: available > 0 && available <= LOW_STOCK,
    min_order: Math.max(1, num(it.product_min_order) || 1),
    max_order: num(it.product_max_order),
    jump_value: Math.max(1, num(it.product_jump_value) || 1),
    status: 1,
  };
}

/**
 * A deterministic, order-independent signature of the basket — sorted `pid:qty` for both in-stock and
 * out-of-stock lines, plus the applied coupon code. This is a CHANGE-DETECTION signal ONLY: it tells
 * Checkout (and the place-time guard) that the basket it last read no longer matches the live cart. It
 * is NEVER a proof of price, discount, coupon or payment validity — every rupee and every eligibility
 * decision stays server-authoritative. Always returns a non-empty base36 string (the empty basket has
 * its own stable value) so the "no basket changed" vs "basket is empty" cases never collide.
 */
export function basketSignature(
  items: ReadonlyArray<{ pid: number; qty: number }>,
  unavailable: ReadonlyArray<{ pid: number; qty: number }>,
  couponName: string | null,
): string {
  const parts = [
    ...items.map((l) => `${l.pid}:${l.qty}`),
    ...unavailable.map((u) => `x${u.pid}:${u.qty}`),
  ].sort();
  if (couponName) parts.push(`#${couponName.trim().toUpperCase()}`);
  const sig = parts.join('|');
  // FNV-1a → unsigned base36: stable across runs, order-independent (parts are sorted), short (<128).
  let h = 0x811c9dc5;
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const EMPTY: CartSummary = {
  items: [],
  unavailable: [],
  notices: [],
  totals: {
    subtotal_paise: 0, promo_paise: 0, coupon_paise: 0, shipping_paise: 0,
    taxable_paise: 0, gst_paise: 0, goods_paise: 0, grand_paise: 0, mrp_paise: 0, savings_paise: 0,
  },
  display: { subtotal: 0, discount: 0, gst: 0, shipping: 0, grand: 0, savings: 0 },
  count: 0,
  total_weight: 0,
  wallet_balance_paise: 0,
  cart_hash: basketSignature([], [], null),
  mov: { required_paise: 0, met: true, shortfall_paise: 0 },
};

/** Map a shared api-get-cart `data` object into the UI's `CartSummary`. */
function toSummary(data: Record<string, unknown>): CartSummary {
  const rawItems = Array.isArray(data.cart_items) ? (data.cart_items as Record<string, unknown>[]) : [];
  const items = rawItems.map(toLine).filter((l): l is CartLine => l !== null);
  const rawOos = Array.isArray(data.out_of_stock_items) ? (data.out_of_stock_items as Record<string, unknown>[]) : [];
  const unavailable = rawOos
    .map((it) => {
      // The backend ships out_of_stock_items with the SAME fields as a cart line, so the product name
      // and image are right here — the UI needs them to tell the customer WHICH item to remove (the
      // New App names them on cart + review; the website used to drop them and show only a count).
      const msg = String(it.stock_message ?? '').trim();
      return {
        pid: num(it.product_id),
        qty: num(it.cart_qty),
        name: String(it.product_name ?? '').trim(),
        image: String(it.product_image ?? '').split(',')[0]!.trim(),
        reason: msg && msg !== 'None' ? msg : 'Out of stock',
      };
    })
    .filter((u) => u.pid);

  const subtotal_paise = paise(data.cart_sub_total);
  const grand_paise = paise(data.cart_grand_total);
  const gst_paise = paise(data.cart_gst);
  const taxable_paise = paise(data.cart_taxable);
  // The applied coupon's discount, for the "Coupon discount" summary line. The backend carries it in
  // `coupon_amount` (the same field the `coupon` object below uses); `cart_discount` is a separate
  // cart-level field that stays 0 on a coupon apply — sourcing coupon_paise from it left the summary
  // with NO coupon line even though the grand total already netted the ₹ off, so the discount just
  // vanished from the breakup. Prefer coupon_amount when a coupon is applied; else fall back.
  const couponName = data.coupon_name ? String(data.coupon_name) : null;
  const coupon_amount_paise = paise(data.coupon_amount);
  const coupon_paise = couponName ? (coupon_amount_paise || paise(data.cart_discount)) : paise(data.cart_discount);
  const mrp_paise = items.reduce((n, l) => n + l.mrp_paise * l.qty, 0) || subtotal_paise;
  // Savings: prefer the server's own `saving_price` (the figure the New App shows — regular − grand,
  // netting any coupon exactly once). Per-line MRP (`product_actual_price`) is NOT on the cart wire,
  // so the line-derived figure is 0 for most carts; fall back to it only when the server omits saving.
  const server_savings_paise = paise(data.saving_price);
  const savings_paise = server_savings_paise > 0 ? server_savings_paise : Math.max(0, mrp_paise - grand_paise);

  // AKT-MOVNET (F-1): the backend sends no `mov`/`app_cart_meta` field, so compute the minimum-order
  // indicator from the NET basket it DOES return — `cart_grand_total` (goods + GST − coupon, shipping
  // excluded) — against the mirrored threshold (config.minOrderValueInr = akt_global_tbl.mov). This is the
  // SAME net rule react-api enforces at submit, so the cart reflects "below minimum" the moment a coupon
  // drops the net under it, instead of the cart saying "met" and only the final submit rejecting. When the
  // backend DOES send `mov`, those authoritative fields win; a 0 threshold keeps the old permissive EMPTY.
  const movThreshold_paise = paise(config.minOrderValueInr);
  const mov =
    data.mov != null
      ? { required_paise: paise(data.mov), met: data.mov_met === true || data.mov_met === 1, shortfall_paise: paise(data.mov_shortfall) }
      : movThreshold_paise > 0
        ? { required_paise: movThreshold_paise, met: grand_paise >= movThreshold_paise, shortfall_paise: Math.max(0, movThreshold_paise - grand_paise) }
        : EMPTY.mov;

  return {
    items,
    unavailable,
    notices: [],
    totals: { subtotal_paise, promo_paise: 0, coupon_paise, shipping_paise: 0, taxable_paise, gst_paise, goods_paise: subtotal_paise, grand_paise, mrp_paise, savings_paise },
    display: { subtotal: subtotal_paise / 100, discount: coupon_paise / 100, gst: gst_paise / 100, shipping: 0, grand: grand_paise / 100, savings: savings_paise / 100 },
    count: num(data.total_cart_items),
    total_weight: num(data.cart_total_weight),
    wallet_balance_paise: paise(data.wallet_amount),
    // Change-detection signature over the authoritative basket (pids+qty+coupon). The backend sends no
    // cart hash, so we derive one here; it drives Checkout's freshness dep + the place-time stale guard.
    cart_hash: basketSignature(items, unavailable, couponName),
    ...(couponName ? { coupon: { code: couponName, discount_paise: coupon_amount_paise, invalidated: false } } : {}),
    mov,
  };
}

/** Unwrap a response → CartSummary, mapping the "empty cart" status:false message to an empty cart. */
function unwrap(r: { status: boolean; data: Record<string, unknown>; message: string }): CartSummary {
  if (!r.status) {
    if (EMPTY_MESSAGES.test(r.message)) return EMPTY;
    throw new CartUnavailableError();
  }
  return toSummary(r.data);
}

export const sharedCart = {
  async get(deviceId: string, token?: string): Promise<CartSummary> {
    return unwrap(await call('api-get-cart', { device_id: deviceId }, token));
  },

  async add(deviceId: string, pid: number, qty: number, token?: string): Promise<CartSummary> {
    const r = await call('api-add-to-cart', { product_id: pid, quantity: qty, device_id: deviceId }, token);
    if (!r.status && !EMPTY_MESSAGES.test(r.message)) throw new CartRejectedError(r.message);
    // add-to-cart returns a partial cart; re-read for the authoritative, fully-mapped summary.
    return this.get(deviceId, token);
  },

  /**
   * Set an ABSOLUTE quantity. The shared API only takes add/minus DELTAS, so we read the current
   * line and send the difference (or add/remove when the line is new/zeroed). Server stays
   * authoritative — we never send a price, only product_id + a quantity delta.
   */
  async set(deviceId: string, pid: number, newQty: number, token?: string): Promise<CartSummary> {
    const current = await this.get(deviceId, token);
    const line = current.items.find((l) => l.pid === pid) ?? current.unavailable.find((u) => u.pid === pid);
    const have = line ? line.qty : 0;
    if (newQty <= 0) return this.remove(deviceId, pid, token);
    if (!line) return this.add(deviceId, pid, newQty, token);
    if (newQty === have) return current;
    const type = newQty > have ? 'add' : 'minus';
    const quantity = Math.abs(newQty - have);
    const r = await call('api-update-cart-item', { product_id: pid, quantity, type, device_id: deviceId }, token);
    if (!r.status && !EMPTY_MESSAGES.test(r.message)) throw new CartRejectedError(r.message);
    return this.get(deviceId, token);
  },

  async remove(deviceId: string, pid: number, token?: string): Promise<CartSummary> {
    const r = await call('api-remove-cart-item', { product_id: pid, device_id: deviceId }, token);
    if (!r.status && !EMPTY_MESSAGES.test(r.message)) throw new CartUnavailableError();
    return this.get(deviceId, token);
  },

  /** Empty the whole cart (api-clear-cart-items) — the shared equivalent of the removed v2/cart/clear. */
  async clear(deviceId: string, token?: string): Promise<CartSummary> {
    const r = await call('api-clear-cart-items', { device_id: deviceId }, token);
    if (!r.status && !EMPTY_MESSAGES.test(r.message)) throw new CartUnavailableError();
    return EMPTY;
  },
};
