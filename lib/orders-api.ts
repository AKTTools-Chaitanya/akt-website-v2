import { config } from './config';
import { firstImage } from './price';

/**
 * Server-side ORDERS client over the shared New-App react-api (one backend, one contract). Used only
 * by the BFF routes (never the browser); the raw app token is forwarded as `Authorization: <token>`.
 *
 * CONTRACT (verified against the New App's legacy/orders.ts + production notes):
 *   api-my-orders  POST {user_id[, limit, page]}  + raw token  → {data:{orders:[row], wallet_amount}}
 *   api-reorder    POST {order_id}                 + raw token  → DELETES the cart, then refills it
 *
 * Notes from source:
 *   - Identity is the TOKEN owner (AKT-IDOR). `user_id` is required-by-validation but ignored — we
 *     forward the server-resolved owner id, never a browser-chosen one.
 *   - Rows are grouped by order_id (newest first). product_names / product_images are
 *     GROUP_CONCAT(DISTINCT …) comma strings — a summary line, not a per-item manifest.
 *   - order_status: 3 shipped · 2 packed · 1 confirmed · 0/else placed. lane: payment_status===1 → paid.
 *   - pagination.total_pages is WRONG server-side (counts addresses) — never use it; page on full-page.
 */

export class OrdersUnavailableError extends Error {
  constructor() {
    super('Your orders are temporarily unavailable.');
    this.name = 'OrdersUnavailableError';
  }
}

export type OrderStage = 'placed' | 'confirmed' | 'packed' | 'shipped';
export type OrderLane = 'paid' | 'unpaid';
export interface OrderSummary {
  id: string;
  placedAt: string;
  stage: OrderStage;
  lane: OrderLane;
  total: number;
  leadItem: string;
  distinctItems: number;
  thumbs: string[];
  courier: string | null;
  gateway: string | null;
}

const PAGE = 20;

function stageOf(code: number): OrderStage {
  return code === 3 ? 'shipped' : code === 2 ? 'packed' : code === 1 ? 'confirmed' : 'placed';
}
const splitConcat = (s: unknown): string[] =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The backend pre-formats shipping/billing address strings by joining fields with ", " even when a
 * field (e.g. the second area line) is blank, which yields empty segments like
 * "Sunrise Apartments, , Vaishali". Collapse them: split on commas, drop blank segments, rejoin —
 * so an empty area line no longer leaves a double comma. (Frontend normalisation only; the shared
 * react-api is unchanged.)
 */
const cleanAddress = (s: unknown): string =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .join(', ');

async function post<T>(path: string, body: Record<string, unknown>, token: string): Promise<T | null> {
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== null) form.append(k, String(v));
  let res: Response;
  try {
    res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: token },
      body: form.toString(),
      cache: 'no-store',
    });
  } catch {
    throw new OrdersUnavailableError();
  }
  if (!res.ok) throw new OrdersUnavailableError();
  return (await res.json().catch(() => null)) as T | null;
}

/** The signed-in customer's orders, newest first (summary rows). */
export async function listOrders(token: string, userId: number | string, page = 1): Promise<OrderSummary[]> {
  const json = await post<{ status?: boolean; data?: { orders?: Record<string, unknown>[] } }>(
    'api-my-orders',
    { user_id: userId, limit: PAGE, page },
    token,
  );
  // status:false with "Records not found" is EMPTY, not an error.
  if (!json?.status || !json.data?.orders) return [];
  return json.data.orders.map((r) => {
    const names = splitConcat(r.product_names);
    return {
      id: String(r.order_id ?? ''),
      placedAt: String(r.created_on ?? ''),
      stage: stageOf(Number(r.order_status ?? 0)),
      lane: Number(r.payment_status ?? 0) === 1 ? 'paid' : 'unpaid',
      total: Number(r.order_value ?? 0),
      leadItem: names[0] ?? 'Order',
      distinctItems: names.length,
      thumbs: splitConcat(r.product_images).slice(0, 4),
      courier: (String(r.courior_name ?? '').trim() || null) as string | null,
      gateway: (String(r.gateway ?? '').trim() || null) as string | null,
    };
  });
}

/** Buy again — DESTRUCTIVE server-side: `api-reorder` clears the cart then refills it from this order. */
export async function reorder(token: string, orderId: string): Promise<{ ok: boolean; message?: string }> {
  const json = await post<{ status?: boolean; message?: string }>('api-reorder', { order_id: orderId }, token);
  return { ok: Boolean(json?.status), message: json?.message };
}

/**
 * One product this customer has paid for before, with whatever the server knows about how often
 * (`buys`) and how recently (`lastBought`). Both are nullable because the pre-patch endpoint sends
 * neither (bare-number wire shape). Mirrors the New App's `BuyAgainItem`.
 */
export interface BuyAgainEntry { id: number; buys: number | null; lastBought: string | null }

/**
 * Order Again — the products this customer has already PAID for, newest purchase first (api-app-buy-again).
 * IDS + optional history meta: names/prices/stock come from the catalogue (getProductsByIds), so a
 * remembered price is never shown stale; `buys`/`lastBought` drive the per-card "4 orders · Mar 2026"
 * line. `user_id` is posted for symmetry but ignored (owner derived from token). `data.pids` is a list
 * of bare numbers (pre-patch) OR `{pid,buys,last_bought}` objects (post-patch) — both accepted, and a
 * count the server did not send stays null (never guessed at 1). `page`/`limit` are forwarded only when
 * asked (the staging endpoint supports paging; a backend that ignores them answers the first page). An
 * empty list means "nothing purchased yet" (not an error).
 */
export async function buyAgainHistory(
  token: string,
  userId: number | string,
  opts?: { page?: number; limit?: number },
): Promise<BuyAgainEntry[]> {
  const body: Record<string, unknown> = { user_id: userId };
  if (opts?.page != null) body.page = opts.page;
  if (opts?.limit != null) body.limit = opts.limit;
  const json = await post<{ status?: boolean; data?: { pids?: unknown } }>('api-app-buy-again', body, token);
  const list = json?.status && Array.isArray(json.data?.pids) ? (json.data!.pids as unknown[]) : [];
  const out: BuyAgainEntry[] = [];
  const seen = new Set<number>();
  for (const v of list) {
    const obj = v && typeof v === 'object' ? (v as { pid?: unknown; buys?: unknown; last_bought?: unknown }) : null;
    const n = Number(obj ? obj.pid : v);
    if (!Number.isInteger(n) || n <= 0 || seen.has(n)) continue;
    seen.add(n);
    const buys = obj ? Number(obj.buys) : NaN;
    const last = obj && typeof obj.last_bought === 'string' ? obj.last_bought : null;
    out.push({ id: n, buys: Number.isInteger(buys) && buys > 0 ? buys : null, lastBought: last });
  }
  return out;
}

/* ============================= ORDER DETAIL (api-view-order) ============================= */
/**
 * CONTRACT (verified against the New App's legacy/orders.ts + adapters/orders.ts on staging
 * release/akt-v53-five-workstreams):
 *   api-view-order  POST {user_id, order_id} + token → data{ orders[] line items, order_status,
 *     payment_status (both LABEL strings at the top level), confirmed_order/packing/packed/shipped,
 *     tracking_link, billing_address, shipping_address, order_sale_price, order_promotional_discount,
 *     order_shipping_charge, order_taxable_amount, order_gst, order_total }
 *
 * The NUMERIC order_status/payment_status ride on the LINE rows (data.orders[0]) — the top-level ones
 * are the server's human labels. So `paid`/`stage` come from orders[0] (fail-closed: unknown → unpaid,
 * which keeps the invoice hidden). Money is passed through untouched: the UI adds items + shipping and
 * shows GST as INCLUDED — never taxable + gst on top. `resume_*` fields exist but are NOT read here
 * (payment recovery is a later phase). Delivered is NEVER inferred from order_status.
 */
export interface OrderLineItem { pid: number; name: string; qty: number; price: number; image: string }
export interface OrderMoney { items: number; discount: number; shipping: number; taxable: number; gst: number; total: number }
export interface OrderTimeline { placedAt: string | null; packedAt: string | null; shippedAt: string | null; deliveredAt: string | null }
export interface OrderDetail {
  id: string;
  paid: boolean;
  lane: OrderLane;
  stage: OrderStage;
  /** The server's own status label (e.g. "Order In Transit") — display only, never used for logic. */
  statusLabel: string;
  placedAt: string;
  lines: OrderLineItem[];
  money: OrderMoney;
  timeline: OrderTimeline;
  shippingAddress: string;
  billingAddress: string;
  courier: string | null;
  trackingLink: string | null;
  /**
   * AKT-ORDERRESUME — the resume fields api-view-order carries for an UNPAID order (added behind the
   * server's `app_resume_payment` flag). They let the web Checkout re-open the ORIGINAL payment for this
   * exact order on return, instead of re-pricing the live cart. All null/0 off the unpaid lane (and on
   * older rows / when the flag is off), so they must be treated as optional forever. Fed to the tested
   * `resumeEligibility` gate (lib/resume.ts); this closes that file's documented wiring gap.
   */
  walletApplied: number;              // resume_wallet_applied — wallet already DEBITED/HELD against this unpaid order
  resumeSessionId: string | null;     // the ORIGINAL Cashfree payment_session_id (unpaid, in-stock, unexpired only)
  resumeExpiresAt: string | null;     // Cashfree order_expiry_time
  resumeBlockedReason: string | null; // server's own refusal wording (today only stock)
  unavailablePids: number[];          // resume_block_pids — the exact short lines
}

/** A server timestamp, or null for empty / all-zero dates. Returned as-written (IST, not TZ-shifted). */
const whenTs = (s: unknown): string | null => {
  const t = String(s ?? '').trim();
  if (!t || t.startsWith('0000') || t.startsWith('00-00-0000') || t.startsWith('0000-00-00')) return null;
  return t;
};

/** Pure mapper (unit-tested) — raw api-view-order `data` → OrderDetail. */
export function mapOrderDetail(orderId: string, d: Record<string, unknown>): OrderDetail {
  const lineRows = (Array.isArray(d.orders) ? d.orders : []) as Record<string, unknown>[];
  const head = lineRows[0] ?? {};
  const payCode = Number(head.payment_status ?? 0);
  const stageCode = Number(head.order_status ?? 0);
  const lines: OrderLineItem[] = lineRows
    .map((r) => ({
      pid: Number(r.pro_id ?? 0),
      name: String(r.pro_name ?? '').trim(),
      qty: Number(r.qty ?? 0),
      price: Number(r.price ?? 0),
      image: firstImage(String(r.pro_image ?? '')),
    }))
    .filter((l) => l.name.length > 0 || l.qty > 0);
  return {
    id: orderId,
    paid: payCode === 1,
    lane: payCode === 1 ? 'paid' : 'unpaid',
    stage: stageOf(stageCode),
    statusLabel: String(d.order_status ?? '').trim(),
    placedAt: whenTs(d.confirmed_order) ?? '',
    lines,
    money: {
      items: Number(d.order_sale_price ?? 0),
      discount: Number(d.order_promotional_discount ?? 0),
      shipping: Number(d.order_shipping_charge ?? 0),
      taxable: Number(d.order_taxable_amount ?? 0),
      gst: Number(d.order_gst ?? 0),
      total: Number(d.order_total ?? 0),
    },
    timeline: {
      placedAt: whenTs(d.confirmed_order),
      packedAt: null, // the server stores no distinct packed clock — shown reached-without-time in the UI
      shippedAt: whenTs(d.shipped) ?? whenTs(d.packed),
      deliveredAt: null, // order_status stops at 3; delivery truth comes only from the courier (see tracking)
    },
    shippingAddress: cleanAddress(d.shipping_address),
    billingAddress: cleanAddress(d.billing_address),
    courier: String(head.courior_name ?? '').trim() || null,
    trackingLink: String(d.tracking_link ?? '').trim() || null,
    // AKT-ORDERRESUME: resume fields — meaningful only off the paid lane. The backend WITHHOLDS the
    // session for a paid / blocked / out-of-stock / expired order, so a present session IS the "still
    // payable" signal; `resumeEligibility` (lib/resume.ts) is the single gate that interprets them.
    walletApplied: payCode === 1 ? 0 : Math.max(0, Number(d.resume_wallet_applied ?? 0)),
    resumeSessionId: payCode === 1 ? null : (String(d.payment_session_id ?? '').trim() || null),
    resumeExpiresAt: payCode === 1 ? null : (String(d.order_expiry_time ?? '').trim() || null),
    resumeBlockedReason: payCode === 1 ? null : (String(d.resume_block_reason ?? '').trim() || null),
    unavailablePids: String(d.resume_block_pids ?? '')
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isFinite(n) && n > 0),
  };
}

/** The signed-in customer's order detail, or null when the order isn't found / is empty. */
export async function getOrderDetail(token: string, userId: number | string, orderId: string): Promise<OrderDetail | null> {
  const json = await post<{ status?: boolean; data?: Record<string, unknown> }>(
    'api-view-order',
    { user_id: userId, order_id: orderId },
    token,
  );
  if (!json?.status || !json.data) return null;
  return mapOrderDetail(orderId, json.data as Record<string, unknown>);
}

/* ============================= ORDER TRACKING (api-track-order) ============================= */
/**
 * api-track-order POST {order_id} + token → data{ tracking_url, shipment? }. Owner-scoped server-side
 * (akt_owner_key). `shipment` (Shiprocket only, ~4%, behind app_native_tracking) carries live scans;
 * it is null for the ~96% on other couriers, leaving only `tracking_url`. `delivered` is the courier's
 * own word (delivered_date / "Delivered") — NEVER inferred from order_status. A malformed shipment is
 * dropped so the external tracking_url is never lost with it.
 */
export interface ShipmentScan { date: string; activity: string; location: string; label: string }
export interface Shipment {
  awb: string;
  courierName: string;
  currentStatus: string;
  etd: string;
  deliveredDate: string | null;
  delivered: boolean;
  scans: ShipmentScan[];
}
export interface OrderTracking { trackingUrl: string | null; shipment: Shipment | null }

/** Pure mapper (unit-tested) — raw api-track-order `data` → OrderTracking. */
export function mapTracking(data: Record<string, unknown>): OrderTracking {
  const url = String(data.tracking_url ?? '').trim();
  let shipment: Shipment | null = null;
  const s = data.shipment as Record<string, unknown> | undefined;
  if (s && typeof s === 'object') {
    try {
      const scans: ShipmentScan[] = (Array.isArray(s.scans) ? s.scans : [])
        .map((x: Record<string, unknown>) => ({
          date: String(x.date ?? '').trim(),
          activity: String(x.activity ?? '').trim(),
          location: String(x.location ?? '').trim(),
          label: String(x.label ?? '').trim(),
        }))
        .filter((x: ShipmentScan) => x.date.length > 0 && x.activity.length > 0);
      const deliveredDate = String(s.delivered_date ?? '').trim() || null;
      const currentStatus = String(s.current_status ?? '').trim();
      shipment = {
        awb: String(s.awb ?? '').trim(),
        courierName: String(s.courier_name ?? '').trim(),
        currentStatus,
        etd: String(s.etd ?? '').trim(),
        deliveredDate,
        delivered: deliveredDate !== null || currentStatus.toLowerCase() === 'delivered',
        scans,
      };
    } catch {
      shipment = null;
    }
  }
  return { trackingUrl: url.length > 0 ? url : null, shipment };
}

export async function trackOrder(token: string, orderId: string): Promise<OrderTracking> {
  const json = await post<{ status?: boolean; data?: Record<string, unknown> }>(
    'api-track-order',
    { order_id: orderId },
    token,
  );
  return mapTracking((json?.data ?? {}) as Record<string, unknown>);
}

/* ============================= INVOICE (api-view-order-invoice) ============================= */
/**
 * api-view-order-invoice POST {user_id, order_id} + token → the authenticated invoice HTML. We take
 * the `html` ONLY (checked at both `html` and `data.html`) and NEVER the guessable unauthenticated
 * `order_invoice_url`. An empty string means "not ready yet". The paid-only gate is enforced by the
 * caller (the invoice page redirects an unpaid order back to its detail before fetching this).
 */
export async function getInvoiceHtml(token: string, userId: number | string, orderId: string): Promise<string> {
  const json = await post<{ html?: unknown; data?: { html?: unknown } }>(
    'api-view-order-invoice',
    { user_id: userId, order_id: orderId },
    token,
  );
  const raw =
    typeof json?.html === 'string' ? json.html : typeof json?.data?.html === 'string' ? json.data.html : '';
  return raw.trim();
}
