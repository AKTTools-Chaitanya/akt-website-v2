import { config } from './config';
import type { UnavailableLine } from './cart-types';

/**
 * Central server-side CHECKOUT client over the shared New-App "react-api" (one backend, one
 * contract). This is the commerce leg of the migration: it replaces the checkout/coupon/wallet
 * stubs with the SAME endpoints the New App production build 4.0.15 uses. It introduces NO new
 * commerce, coupon, wallet, order or payment lifecycle — the backend owns all of it.
 *
 * CONTRACT (verified from New-App source: src/api/legacy/checkout.ts, adapters/checkout.ts,
 * domain/checkout.ts — the behavioural reference established by Phase 5A.2):
 *   api-view-checkout         POST {user_id, device_id}                 + raw token
 *   api-show-courier-charges  POST {total_weight, delivery_postcode, address, phone}  (NO auth)
 *   api-coupon-codes          GET                                       + raw token
 *   api-apply-coupon          POST {user_id, coupon_code, total_value}  + raw token
 *   api-remove-coupon         POST {user_id, used_coupon_id}            + raw token
 *   api-submit-checkout       POST {user_id,email,device_id,customaddress,total,shippingrate,
 *                                   payment_type,client_order_ref[,used_coupon_name,used_coupon_id,
 *                                   company_name,gst_number,agent_id, billing _ship fields]} + raw token
 *   api-cashfree-payment-status POST {cashfree_order_id, type}          (auth-exempt — BFF gates ownership)
 *
 * MONEY-SAFETY INVARIANTS (do not "simplify"):
 *   - The browser never sends an authoritative amount. `total` and `total_value` are the SERVER's
 *     own figures, read back from api-view-checkout.
 *   - apply-coupon posts `total_value = couponBasis = round(cart_taxable + cart_gst)` — the
 *     PRE-coupon basket (AKT-CPNBASIS), NOT the already-discounted grand total. The server validates
 *     min_order against it; posting the discounted grand underprices a re-apply.
 *   - submit posts `total = cart_grand_total` (coupon already netted exactly once).
 *   - wallet is a yes/no toggle (`payment_type: 'wallet' | 'cashfree'`), never an amount. The
 *     balance comes only from `wallet_amount`, never computed in the browser.
 *   - `shippingrate` is the composite "<charge>-<courier name>"; the server explodes it on the dash.
 *   - identity is the TOKEN owner (AKT-IDOR); user_id is the token owner's OWN id, never a
 *     browser-chosen one.
 *   - the client NEVER declares a payment PAID/FAILED. api-cashfree-payment-status is read through,
 *     unmapped, in this phase; the verdict map is deferred until the human sandbox pass.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};
/** Rupees → paise, matching lib/shared-cart.ts. Rounded to the nearest paisa. */
export const toPaise = (rupees: number): number => Math.round(num(rupees) * 100);

export class CheckoutUnavailableError extends Error {
  constructor(message = 'Checkout is temporarily unavailable.') {
    super(message);
    this.name = 'CheckoutUnavailableError';
  }
}

/**
 * AKT-CHECKOUT4XX (F-1) — a BUSINESS-RULE rejection from the backend: the react-api answered with a
 * well-formed HTTP-200 `{ status:false, message }` for a reason the customer can act on (below MOV,
 * coupon/address/stock). It is NOT an outage. Distinct from {@link CheckoutUnavailableError} (a
 * transport/parse failure, or a non-2xx body) so the BFF can surface it as a 4xx carrying the backend's
 * OWN message, instead of mis-mapping every `{status:false}` to a 502. `message` is the backend's verbatim
 * wording; `backendMessage` keeps it even if a caller rewrites `message`.
 */
export class CheckoutRejectedError extends Error {
  readonly backendMessage: string;
  constructor(message = 'Your order could not be placed.') {
    super(message);
    this.name = 'CheckoutRejectedError';
    this.backendMessage = message;
  }
}

/** The react-api is HTTP-200-always with a `status` boolean. "Empty" messages are not errors. */
const EMPTY_MESSAGES = /no items in the cart|cart is empty|cart items? not found|records not found|not found/i;

async function call(
  path: string,
  body: Record<string, string | number | undefined> | null,
  opts: { token?: string; method?: 'GET' | 'POST'; auth?: boolean } = {},
): Promise<{ status: boolean; data: Record<string, unknown>; message: string; raw: Record<string, unknown>; httpOk: boolean }> {
  const method = opts.method ?? 'POST';
  if (config.readOnly && method === 'POST' && path !== 'api-view-checkout' && path !== 'api-show-courier-charges' && path !== 'api-cashfree-payment-status') {
    // view-checkout / courier-charges / payment-status are reads despite POST; coupon apply/remove
    // and submit are writes and must be blocked when the client is pointed at a read-only target.
    throw new Error(`[read-only guard] Blocked checkout write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const headers: Record<string, string> = {};
  if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (opts.auth !== false && opts.token) headers.Authorization = opts.token; // RAW — no "Bearer"

  let init: RequestInit;
  let url = `${config.apiBase}/${path}`;
  if (method === 'GET') {
    init = { method, headers, cache: 'no-store' };
  } else {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(body ?? {})) if (v !== undefined && v !== '') form.append(k, String(v));
    init = { method, headers, body: form.toString(), cache: 'no-store' };
  }

  let json: { status?: unknown; data?: unknown; message?: unknown };
  let httpOk = false;
  try {
    const res = await fetch(url, init);
    httpOk = res.ok; // captured so a well-formed 2xx {status:false} (a business rejection) can be told apart from a non-2xx body (an outage)
    json = await res.json();
  } catch (err) {
    console.error(`[checkout-api] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new CheckoutUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const raw = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const data = (json?.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  return { status: json?.status === true, data, message, raw, httpOk };
}

/* ----------------------------------------------------------------- view-checkout (money totals) */

export interface CheckoutTotalsView {
  itemsTotal: number;       // pre-coupon items total (rupees): cart_sub_total + coupon.amount
  grandTotal: number;       // cart_grand_total (rupees, coupon-netted, incl GST, NO shipping)
  discount: number;         // product-level discount (rupees)
  gst: number;              // cart_gst (rupees)
  taxable: number;          // cart_taxable (rupees)
  couponBasis: number;      // round(cart_taxable + cart_gst) — AKT-CPNBASIS, what apply-coupon posts
  weightKg: number;         // cart_total_weight
  walletBalance: number;    // wallet_amount (SETTLED balance; hold-unaware — never the source of a committed allocation)
  coupon: { code: string; amount: number; id: string } | null;
  couponDropped: 'expired' | 'below_minimum' | null;
  droppedCoupon: { code: string; id: string } | null;
  minimumOrder: { value: number; met: boolean; shortfall: number } | null;
  /**
   * AKT-RESVVIEW: lines api-view-checkout reports as unavailable in `out_of_stock_items`. Unlike
   * api-get-cart — which judges stock on PHYSICAL qty — view-checkout judges on AVAILABILITY
   * (`akt_available()`, physical minus live reservations) when `stock_reservation_v1` is on. It is
   * the same read api-submit-checkout reserves against, so an item whose last unit is held by another
   * order appears here at CHECKOUT time instead of only being refused at Place Order. Empty when the
   * flag is off or nothing is blocked. Same wire fields as get-cart's out_of_stock_items.
   */
  unavailable: UnavailableLine[];
}

/** Map one api-view-checkout `out_of_stock_items` entry (same wire fields as a cart line). */
function toUnavailable(it: Record<string, unknown>): UnavailableLine {
  const msg = str(it.stock_message).trim();
  return {
    pid: num(it.product_id),
    qty: num(it.cart_qty),
    name: str(it.product_name).trim(),
    image: str(it.product_image).split(',')[0]!.trim(),
    reason: msg && msg !== 'None' ? msg : 'Out of stock',
  };
}

/** api-view-checkout — the server's authoritative checkout totals for the token owner's cart. */
export async function viewCheckout(token: string, deviceId: string): Promise<CheckoutTotalsView> {
  const r = await call('api-view-checkout', { user_id: '0', device_id: deviceId }, { token });
  if (!r.status && EMPTY_MESSAGES.test(r.message)) {
    // An empty cart is not an error; return a zeroed view so the summary reads "nothing to check out".
    return emptyTotals();
  }
  if (!r.status) throw new CheckoutUnavailableError(r.message || undefined);
  const d = r.data;
  const code = str(d.coupon_name).trim();
  const amount = num(d.coupon_amount);
  const coupon = code && amount > 0 ? { code, amount, id: str(d.used_coupon_id) } : null;
  const dropped = str(d.coupon_dropped_reason);
  const couponDropped = coupon === null && (dropped === 'expired' || dropped === 'below_minimum') ? (dropped as 'expired' | 'below_minimum') : null;
  const dropCode = str(d.coupon_dropped_name).trim();
  const dropId = str(d.coupon_dropped_id).trim();
  const droppedCoupon = couponDropped === 'below_minimum' && dropCode !== '' && dropId !== '' ? { code: dropCode, id: dropId } : null;
  const taxable = num(d.cart_taxable);
  const gst = num(d.cart_gst);
  const basis = Math.round(taxable + gst);
  const subTotal = num(d.cart_sub_total); // already coupon-netted (= round(grand_total)) per New-App note
  const movDefined = d.mov !== undefined && d.mov !== null;
  // AKT-MOVNET (F-1): api-view-checkout emits `mov`/`mov_satisfied`/`mov_shortfall`, but it computes
  // `mov_satisfied` on the GROSS subtotal (Σ line totals, coupon NOT subtracted), while submitcheckout
  // enforces MOV on the NET `cart_grand_total` (= goods + GST − coupon, shipping EXCLUDED). Trusting
  // `mov_satisfied` therefore lets a below-MOV (post-coupon) order pass the checkout summary and then 4xx
  // at submit — the F-1 bug. So we take only the THRESHOLD from the backend (`mov`, admin-owned
  // akt_global_tbl.mov) when present, and ALWAYS compute met/shortfall ourselves on the NET grandTotal —
  // the same net rule submitcheckout and api-get-cart (`mov_met`) use. Verified on live staging 2026-12-21:
  // view-checkout returned mov_satisfied:true for a net-₹696 cart (gross ₹796) while submit rejected it;
  // the backend's own two endpoints disagree, so V2 must not relay the gross verdict.
  const grandTotal = num(d.cart_grand_total);
  const movThreshold = movDefined && num(d.mov) > 0 ? num(d.mov) : config.minOrderValueInr;
  const rawOos = Array.isArray(d.out_of_stock_items) ? (d.out_of_stock_items as Record<string, unknown>[]) : [];
  const unavailable = rawOos.map(toUnavailable).filter((u) => u.pid);
  return {
    itemsTotal: subTotal + (coupon?.amount ?? 0),
    grandTotal,
    discount: num(d.cart_discount),
    gst,
    taxable,
    couponBasis: basis > 0 ? basis : subTotal + (coupon?.amount ?? 0),
    weightKg: num(d.cart_total_weight),
    walletBalance: num(d.wallet_amount),
    coupon,
    couponDropped,
    droppedCoupon,
    minimumOrder: movThreshold > 0
      ? { value: movThreshold, met: grandTotal >= movThreshold, shortfall: Math.max(0, movThreshold - grandTotal) }
      : null,
    unavailable,
  };
}

function emptyTotals(): CheckoutTotalsView {
  return {
    itemsTotal: 0, grandTotal: 0, discount: 0, gst: 0, taxable: 0, couponBasis: 0, weightKg: 0,
    walletBalance: 0, coupon: null, couponDropped: null, droppedCoupon: null, minimumOrder: null,
    unavailable: [],
  };
}

/* --------------------------------------------------------------------- courier / delivery charges */

export interface CourierOption { id: string; courier: string; charge: number; kind: 'standard' | 'fast'; eta: string }

/**
 * api-show-courier-charges — auth-exempt. Returns the delivery options for a weight + pincode.
 * `shippingrate` composite is rebuilt at submit time via shippingRateParam(option).
 */
export async function courierCharges(q: { weightKg: number; pincode: string; address: string; phone: string }): Promise<CourierOption[]> {
  const r = await call('api-show-courier-charges', {
    total_weight: q.weightKg, delivery_postcode: q.pincode, address: q.address, phone: q.phone,
  }, { auth: false });
  if (!r.status) return [];
  const d = r.data;
  const opts: CourierOption[] = [];
  const toOpt = (row: unknown, kind: 'standard' | 'fast'): CourierOption | null => {
    if (!row || typeof row !== 'object') return null;
    const o = row as Record<string, unknown>;
    const courier = str(o.courier_name).trim();
    if (!courier) return null;
    return { id: `${kind}:${courier}`, courier, charge: num(o.shippingrate), kind, eta: str(o.etd ?? o.eta) };
  };
  const fast = toOpt(d.fast_delivery_charges, 'fast');
  if (fast) opts.push(fast);
  const common = Array.isArray(d.common_shipping_charges) ? d.common_shipping_charges : [];
  for (const row of common) { const o = toOpt(row, 'standard'); if (o) opts.push(o); }
  return opts;
}

/** `shippingrate` is posted as "<charge>-<courier name>"; the server explodes it on the dash. */
export function shippingRateParam(o: Pick<CourierOption, 'charge' | 'courier'>): string {
  return `${o.charge}-${o.courier}`;
}

/* -------------------------------------------------------------------------------------- coupons */

export interface CouponRow { code: string; discount: number; minOrder: number; validTill: string; alreadyUsed: boolean }

/** api-coupon-codes (GET). Returns the whole table; expired rows are filtered by the caller. */
export async function listCoupons(token: string): Promise<CouponRow[]> {
  const r = await call('api-coupon-codes', null, { token, method: 'GET' });
  if (!r.status) return [];
  const inner = (r.data.coupons ?? (r.raw.data as Record<string, unknown>)?.coupons) as unknown;
  const rows = Array.isArray(inner) ? inner : [];
  return rows
    .map((row) => {
      const o = row as Record<string, unknown>;
      return { code: str(o.coupen_name).trim(), discount: num(o.discount), minOrder: num(o.min_order), validTill: str(o.validity_till).trim(), alreadyUsed: num(o.already_used) > 0 };
    })
    .filter((c) => c.code.length > 0);
}

/** Mirrors the server rule `validity_till <= currentDate` (<=, so TODAY is expired). Blank = expired. */
export function isCouponExpired(validTill: string, todayYmd: string): boolean {
  const v = (validTill ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return true;
  return v.slice(0, 10) <= todayYmd;
}

export function todayYmd(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** api-apply-coupon. `totalValue` MUST be couponBasis (AKT-CPNBASIS), the PRE-coupon basket. */
export async function applyCoupon(token: string, userId: string, code: string, couponBasisRupees: number): Promise<{ ok: boolean; message: string }> {
  const r = await call('api-apply-coupon', { user_id: userId, coupon_code: code, total_value: couponBasisRupees }, { token });
  return { ok: r.status, message: r.message };
}

/** api-remove-coupon. Takes the used_coupon_id (the reservation row), never the code. */
export async function removeCoupon(token: string, userId: string, usedCouponId: string): Promise<{ ok: boolean; message: string }> {
  const r = await call('api-remove-coupon', { user_id: userId, used_coupon_id: usedCouponId }, { token });
  return { ok: r.status, message: r.message };
}

/* ---------------------------------------------------------------------------------------- agents */

export interface AgentRow { id: string; name: string }

/**
 * api-agent-lists (GET, auth) — the callers a customer may credit for this order. The backend strips
 * the projection to {id, agent_name} behind its own app_response_strip flag. An empty roster answers
 * status:false "Agent not found.", which is not an error — the New App shows an empty list and lets
 * checkout continue, so we return []. The selected agent is submitted as agent_id; the backend owns
 * the attribution (agent_id > 0 is what makes an order a conversion-credit candidate).
 */
export async function listAgents(token: string): Promise<AgentRow[]> {
  const r = await call('api-agent-lists', null, { token, method: 'GET' });
  if (!r.status) return [];
  const inner = (r.data.agents ?? (r.raw.data as Record<string, unknown>)?.agents) as unknown;
  const rows = Array.isArray(inner) ? inner : [];
  return rows
    .map((row) => {
      const o = row as Record<string, unknown>;
      return { id: str(o.id).trim(), name: str(o.agent_name).trim() };
    })
    .filter((a) => a.id !== '' && a.name !== '');
}

/* --------------------------------------------------------------------------- submit (order create) */

export interface SubmitArgs {
  userId: string;            // the token owner's OWN id (never browser-chosen)
  email: string;
  deviceId: string;
  addressId: string;
  serverGrandTotal: number;  // cart_grand_total from a fresh view-checkout (rupees)
  shippingRate: string;      // "<charge>-<courier name>"
  useWallet: boolean;
  clientOrderRef: string;    // web_ ref, stable per basket
  couponName?: string | null;
  usedCouponId?: string | null;
  agentId?: string | null;
  gstCompany?: string | null;
  gstNumber?: string | null;
  /**
   * AKT-BILLADDR: a billing address that DIFFERS from the delivery address (invoice only). `null`
   * (same as delivery) sends no `_ship` fields, so the server stores NULL in those columns — the
   * byte-identical no-billing behaviour every order has had. The courier is always quoted from the
   * DELIVERY address, so billing can never move the parcel, the quote or the charge.
   */
  billing?: { name: string; line1: string; line2?: string; city: string; state: string; pincode: string } | null;
}

export interface SubmitResult {
  orderId: string;
  paymentSessionId: string | null;
  cfOrderId: string | null;
  /**
   * AKT-CFAMT (F4): the backend-authoritative amount Cashfree will charge for this order
   * (`order_reponse.order_amount`, rupees, already net of wallet + coupon). It is the ONLY figure
   * that proves the sheet agrees with what the customer was shown. `null` when the backend did not
   * return a valid (finite, non-negative) amount — the caller must then NOT fabricate one.
   */
  orderAmount: number | null;
  alreadyPaid: boolean;
  recovery: 'replace-allowed' | 'reconcile-required' | null;
  message: string;
}

/** Strictly read a finite, non-negative rupee amount, or null. Rejects NaN/negative/malformed. */
function safeAmount(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * api-submit-checkout. A repeated `client_order_ref` is answered with the EXISTING order and its
 * ORIGINAL payment session (AKT-APPIDEM) — this is how same-basket retry and duplicate protection
 * work, and why the ref must be stable per basket. GST is sent only as a complete pair; billing
 * override is omitted this phase (delivery == billing, byte-identical to no-billing).
 */
export async function submitCheckout(token: string, p: SubmitArgs): Promise<SubmitResult> {
  const body: Record<string, string | number | undefined> = {
    user_id: p.userId,
    email: p.email,
    device_id: p.deviceId,
    customaddress: p.addressId,
    total: p.serverGrandTotal,
    shippingrate: p.shippingRate,
    payment_type: p.useWallet ? 'wallet' : 'cashfree',
    client_order_ref: p.clientOrderRef,
    ...(p.couponName ? { used_coupon_name: p.couponName } : {}),
    ...(p.usedCouponId ? { used_coupon_id: p.usedCouponId } : {}),
    ...(p.agentId ? { agent_id: p.agentId } : {}),
    ...(p.gstCompany && p.gstNumber ? { company_name: p.gstCompany, gst_number: p.gstNumber } : {}),
    // AKT-BILLADDR: the six `_ship` fields submitcheckout_post() writes for a separate billing
    // address. The server treats a non-empty ship_address as "this order has a separate billing
    // address"; ship_address2 is dropped when blank rather than sent empty.
    ...(p.billing
      ? {
          shipping_name: p.billing.name,
          ship_address: p.billing.line1,
          ...(p.billing.line2 ? { ship_address2: p.billing.line2 } : {}),
          state_ship: p.billing.state,
          city_ship: p.billing.city,
          zipcode_bill: p.billing.pincode,
        }
      : {}),
  };
  const r = await call('api-submit-checkout', body, { token });

  // The already-paid reply is status:false + duplicate:true BY DESIGN — not an error. The duplicate
  // reply may carry order_reponse verbatim (AKT-CFAMT), so read the amount when present.
  if (r.status === false && r.raw.duplicate === true) {
    const dupResp = r.raw.order_reponse as Record<string, unknown> | undefined;
    return { orderId: str(r.raw.order_id), paymentSessionId: null, cfOrderId: null, orderAmount: dupResp ? safeAmount(dupResp.order_amount) : null, alreadyPaid: true, recovery: null, message: r.message };
  }
  // AKT-APPORDER recovery — explicit signals the backend emits only after inspecting the claim row,
  // the order's rows AND Cashfree. Never inferred from status:false.
  if (r.status === false && (r.raw.recovery === 'replace-allowed' || r.raw.recovery === 'reconcile-required')) {
    return { orderId: str(r.raw.order_id), paymentSessionId: null, cfOrderId: null, orderAmount: null, alreadyPaid: false, recovery: r.raw.recovery as SubmitResult['recovery'], message: r.message };
  }
  // AKT-CHECKOUT4XX (F-1): transport/parse failures already threw CheckoutUnavailableError inside `call`,
  // so reaching here means the backend returned a parsed response with status:false that is NOT a
  // duplicate/recovery signal. A well-formed 2xx body is a BUSINESS rejection (MOV, coupon, address,
  // stock) → CheckoutRejectedError, which the BFF surfaces as a 4xx with the backend's own wording. Only a
  // non-2xx body is a genuine upstream failure → unavailable (502).
  if (!r.status) {
    if (r.httpOk) throw new CheckoutRejectedError(r.message || 'Your order could not be placed.');
    throw new CheckoutUnavailableError(r.message || undefined);
  }

  // AKT-WALONLY — fully wallet-funded order (no Cashfree leg). The backend (`sendOrderByWallet`) takes
  // this branch ONLY when the settled wallet balance covers the whole order; it has ALREADY debited the
  // wallet and marked the order PAID (order_status=1, payment_status=1) at placement, and replies
  // `{status:true, payment_type:'Wallet', amount, order_id}` with NO `order_reponse`/payment session
  // (the Cashfree branch replies `payment_type:'Cashfree'` + `order_reponse`). Report it as paid using
  // the backend's OWN `payment_type` signal — never inferred from client state — so the UI shows the
  // success screen (not the no-session "payment not started" state), the cart clears and GA4 purchase
  // fires once. There is no payment session to open because none exists.
  if (str(r.raw.payment_type).toLowerCase() === 'wallet') {
    return { orderId: str(r.raw.order_id ?? r.data.order_id), paymentSessionId: null, cfOrderId: null, orderAmount: safeAmount(r.raw.amount ?? r.data.amount), alreadyPaid: true, recovery: null, message: r.message };
  }

  const orderResp = (r.data.order_reponse ?? r.raw.order_reponse) as Record<string, unknown> | undefined; // sic: 'order_reponse' is the production contract — do NOT "fix" the spelling
  return {
    orderId: str(r.data.order_id ?? r.raw.order_id),
    paymentSessionId: orderResp ? (str(orderResp.payment_session_id) || null) : null,
    cfOrderId: orderResp ? (str(orderResp.cf_order_id ?? orderResp.order_id) || null) : null,
    orderAmount: orderResp ? safeAmount(orderResp.order_amount) : null, // AKT-CFAMT (F4) — authoritative
    alreadyPaid: false,
    recovery: null,
    message: r.message,
  };
}

/* ----------------------------------------------------------------- payment status (READ boundary) */

export interface PaymentStatusView {
  orderStatus: string;        // raw order-level status (ACTIVE/PAID/TERMINATED/EXPIRED/…), as the server reports it
  raw: Record<string, unknown>;
}

/**
 * api-cashfree-payment-status — the ONLY authority on whether a payment happened. Auth-exempt at the
 * backend, so the BFF route MUST gate ownership (order must belong to this session's checkout
 * identity) before calling this.
 *
 * PHASE 5B BOUNDARY: this returns the backend's raw order status UNMAPPED. It deliberately does NOT
 * decide paid/failed/dropped — that verdict map is deferred until the human-driven sandbox pass
 * (Phase 5A.2 §10). The client must treat the backend as the sole authority and must never read a
 * client cancellation or USER_DROPPED as proof of failure.
 */
/**
 * Extract the backend order status from an api-cashfree-payment-status response. The authoritative
 * value is nested at `order_reponse.order_status` (the misspelling is the production contract); the
 * endpoint returns `order_reponse` at the raw top level (there is no `data` wrapper for this call),
 * but we also check a `data`-wrapped shape and the legacy top-level keys for compatibility. Pure +
 * total; returns an UPPERCASED string, or '' when absent/unknown. NEVER maps to a verdict here.
 */
export function pickOrderStatus(raw: Record<string, unknown>, data: Record<string, unknown> = {}): string {
  const nested = (o: Record<string, unknown> | undefined): unknown =>
    o && typeof o.order_reponse === 'object' && o.order_reponse !== null
      ? (o.order_reponse as Record<string, unknown>).order_status
      : undefined;
  return str(nested(raw) ?? nested(data) ?? data.order_status ?? raw.order_status ?? '').toUpperCase();
}

export async function paymentStatus(aktOrderId: string): Promise<PaymentStatusView> {
  // Status lookups key on the AKT order_id, NOT the cf_order_id (which returns "Order not found.").
  const r = await call('api-cashfree-payment-status', { cashfree_order_id: aktOrderId, type: 'order' }, { auth: false });
  // The backend nests the real status under `order_reponse.order_status`; read that first (P1b fix).
  const orderStatus = pickOrderStatus(r.raw, r.data);
  return { orderStatus, raw: r.raw };
}

/* ------------------------------------------------- dropped-transaction (D1: New-App parity) */

/**
 * api-dropped-cashfree-transactions — resolves a DROPPED Cashfree attempt: it asks the shared backend
 * to terminate the gateway order and, only once the backend has INDEPENDENTLY confirmed the order is
 * unpayable, release any wallet hold. This is the exact endpoint, request contract and strictly-true
 * response discipline the New App uses (nextGenApp src/api/legacy/checkout.ts:483 `dropTransaction`).
 *
 * WHY V2 GAINS FROM IT: V2 is backend-authoritative and never terminates an order itself — it polls
 * api-cashfree-payment-status and leaves an unresolved order ACTIVE/resumable, relying on the shared
 * sweeper to reconcile it eventually (≤ the sweeper interval). This call lets a demonstrably-dropped
 * order (and the wallet money a combined wallet+Cashfree order was holding) be released PROMPTLY
 * instead, closing the one payment-path parity gap D1.
 *
 * SAFETY — it does NOT change the payment lifecycle:
 *   - the backend owns the verdict. This call cannot mark anything PAID/FAILED; it asks the backend to
 *     re-read Cashfree and act only if the parent order is terminal with no attempt that could settle.
 *   - V2 ALWAYS sends RECONCILE (the "returned with no verdict" path, see lib/payment-flow.ts
 *     `shouldReconcile`), which ASSERTS NOTHING — a still-settleable attempt is answered transient and
 *     the order stays ACTIVE/resumable. AKT-UPIBACK 2026-12-19: V2 no longer asserts USERDROPPED on a
 *     `payment_aborted`, because the Web SDK cannot distinguish a definitive sheet dismissal from a mere
 *     UPI-app round-trip (both resolve `payment_aborted`); asserting the drop wrongly terminated a still-
 *     payable UPI-back order and dropped its restored wallet. The call runs AFTER the authoritative
 *     backend poll, and a late SUCCESS always wins (`refuse:backend-paid`). FAILED/USERDROPPED stay in
 *     the contract for parity/tests; V2 never asserts either.
 *   - idempotency is the CLIENT's responsibility (the endpoint has no server guard of its own): the
 *     caller fires it at most once per order while unsettled — see `makeDropGuard` / `dropIsSettled`.
 */
export type DropStatus = 'FAILED' | 'USERDROPPED' | 'RECONCILE';

/** The known terminal-reason words that may change a SCREEN. Anything else is read as '' (unknown). */
export type DropTerminalReason = '' | 'dropped' | 'declined' | 'reversed';
const DROP_TERMINAL_REASON_WORDS: readonly DropTerminalReason[] = ['dropped', 'declined', 'reversed'];

/**
 * The strictly-true reading of the drop endpoint's reply (same shape as the New App's `DropResult`):
 *   - `released`      true ONLY when the backend confirms it moved a wallet hold 0 → 2. A refusal, an
 *                     unpatched backend (field absent), a malformed body or a network error are false,
 *                     which the caller must read as "not confirmed", never as "failed".
 *   - `reason`        the backend's own `release_reason` word (drives the settled/transient classifier).
 *   - `terminal`      true ONLY when the backend's independent re-read says the order is terminal.
 *   - `terminalReason` read against the KNOWN word list; any other/newer/malformed value → ''.
 */
export interface DropResult {
  released: boolean;
  reason: string;
  terminal: boolean;
  terminalReason: DropTerminalReason;
}

export async function dropTransaction(token: string, orderId: string, status: DropStatus): Promise<DropResult> {
  try {
    const r = await call('api-dropped-cashfree-transactions', { order_id: orderId, status }, { token });
    const raw = r.raw as {
      wallet_released?: unknown; release_reason?: unknown; order_terminal?: unknown; terminal_reason?: unknown;
    };
    return {
      // strictly true: anything non-boolean, including an absent field from an unpatched backend, is
      // NOT a confirmed release. Reserved money is never shown as spendable on an assumption.
      released: raw.wallet_released === true,
      reason: typeof raw.release_reason === 'string' && raw.release_reason ? raw.release_reason : 'unknown',
      terminal: raw.order_terminal === true,
      terminalReason: DROP_TERMINAL_REASON_WORDS.includes(raw.terminal_reason as DropTerminalReason)
        ? (raw.terminal_reason as DropTerminalReason)
        : '',
    };
  } catch {
    // best effort: a dropped attempt must never block or error the UI. Unreachable is NOT "released",
    // and NOT terminal — the order stays open so a later read/sweeper can still resolve it.
    return { released: false, reason: 'unreachable', terminal: false, terminalReason: '' };
  }
}
