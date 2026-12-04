import { config } from './config';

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
 * Order Again — the product ids this customer has already PAID for, newest purchase first (api-app-buy-again).
 * IDS ONLY by design: names/prices/stock come from the catalogue (getProductsByIds), so a remembered
 * price is never shown stale. `user_id` is posted for symmetry but ignored (owner derived from token).
 * `data.pids` is a list of bare numbers today, or `{pid,...}` objects once the backend patch lands —
 * both are accepted. Endpoint caps at 20; an empty list means "nothing purchased yet" (not an error).
 */
export async function buyAgainIds(token: string, userId: number | string): Promise<number[]> {
  const json = await post<{ status?: boolean; data?: { pids?: unknown } }>('api-app-buy-again', { user_id: userId }, token);
  const list = json?.status && Array.isArray(json.data?.pids) ? (json.data!.pids as unknown[]) : [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const v of list) {
    const n = Number(v && typeof v === 'object' ? (v as { pid?: unknown }).pid : v);
    if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}
