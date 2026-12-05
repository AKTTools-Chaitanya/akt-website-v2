import { config } from './config';
import { walletTxnStatus, WALLET_TXN_LABEL, type WalletTxn } from './wallet-domain';

/**
 * Server-side WALLET client over the shared New-App "react-api" (one backend, one contract). Mirrors
 * the New App's src/api/legacy/wallet.ts + services/wallet.ts (@ 4f408f7). Introduces NO wallet
 * business logic — the backend owns balance, holds, settlement and the Cashfree lifecycle.
 *
 * CONTRACT (verified from New-App source + a live staging read 2026-12-05):
 *   api-user-wallets            POST {user_id, page, limit}   + raw token   → history + settled total
 *   api-add-wallet              POST {user_id, amount, type:'add'} + raw token → {order_id, order_reponse}
 *   api-cashfree-payment-status POST {cashfree_order_id, type:'wallet'}      (NO auth — BFF gates ownership)
 *   (balance) api-view-checkout POST {user_id, device_id}     + raw token    → data.wallet_amount
 *
 * MONEY-SAFETY INVARIANTS (do not "simplify"):
 *   - The SPENDABLE balance is the cart/checkout response's `wallet_amount` (= akt_app_wallet_available,
 *     settled − holds). It is NEVER the api-user-wallets `wallet_amount` (settled-only), and it is NEVER
 *     computed in the browser by summing rows.
 *   - The balance must survive an EMPTY cart: api-view-checkout answers status:false ("No items in the
 *     cart.") but still carries `data.wallet_amount`, so we read `data` regardless of `status`.
 *   - A top-up WRITE (api-add-wallet) creates a status=0 row and does NOT debit; nothing here reverses it.
 *   - `cashfree_payment_session_id` is on the history wire but is NEVER read/returned (so it cannot be
 *     logged, cached or rendered).
 *   - identity is the TOKEN owner (AKT-IDOR); `user_id` is sent for validation but the backend overrides it.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};

export class WalletUnavailableError extends Error {
  constructor(message = 'Your wallet is temporarily unavailable.') {
    super(message);
    this.name = 'WalletUnavailableError';
  }
}

/** The react-api is HTTP-200-always with a `status` boolean. These "no rows" messages are not errors. */
const EMPTY_MESSAGES = /records not found|no records|no items in the cart|cart is empty|cart items? not found|not found/i;

async function call(
  path: string,
  body: Record<string, string | number | undefined>,
  opts: { token?: string; auth?: boolean } = {},
): Promise<{ status: boolean; data: Record<string, unknown>; message: string; raw: Record<string, unknown> }> {
  // Only api-add-wallet is a write; the rest (history, balance, status) are reads despite POST.
  if (config.readOnly && path === 'api-add-wallet') {
    throw new Error(`[read-only guard] Blocked wallet write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (opts.auth !== false && opts.token) headers.Authorization = opts.token; // RAW — no "Bearer"
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== '') form.append(k, String(v));

  let json: { status?: unknown; data?: unknown; message?: unknown };
  try {
    const res = await fetch(`${config.apiBase}/${path}`, { method: 'POST', headers, body: form.toString(), cache: 'no-store' });
    json = await res.json();
  } catch (err) {
    console.error(`[wallet-api] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new WalletUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const raw = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const data = (json?.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  return { status: json?.status === true, data, message, raw };
}

/* ---------------------------------------- balance (spendable) ---------------------------------------- */

/**
 * The spendable wallet balance (rupees) = api-view-checkout `data.wallet_amount` (hold-aware). Read
 * `data` even when `status` is false (empty cart), so a customer with money but an empty cart still
 * sees their real balance (AKT-WALLETEMPTY). Never the api-user-wallets settled total.
 */
export async function walletBalance(token: string, deviceId: string): Promise<number> {
  const r = await call('api-view-checkout', { user_id: '0', device_id: deviceId }, { token });
  // The balance rides on `data.wallet_amount` in both the ok and the empty-cart answers.
  if (r.status || EMPTY_MESSAGES.test(r.message)) return num(r.data.wallet_amount);
  throw new WalletUnavailableError(r.message || undefined);
}

/* ------------------------------------------- history ------------------------------------------- */

/** Map one api-user-wallets row → the UI WalletTxn. `cashfree_payment_session_id` is never read. */
export function toWalletTxn(row: Record<string, unknown>): WalletTxn {
  const type = str(row.type);
  const status = walletTxnStatus(type, str(row.status), str(row.cashfree_order_status) || null, str(row.remarks));
  return {
    id: str(row.id),
    direction: type === 'add' ? 'credit' : 'debit',
    amount: Math.abs(num(row.amount)),
    status,
    label: WALLET_TXN_LABEL[status],
    remarks: str(row.remarks),
    reference: str(row.transaction_id) || str(row.id),
    orderId: str(row.order_id) ? str(row.order_id) : null,
    createdAt: str(row.created_on),
  };
}

export const HISTORY_PAGE_SIZE = 20;

/**
 * api-user-wallets — one page of ledger rows (newest first). Paging is "did this page come back full"
 * (rows.length >= limit), matching the New App, not the server's total_pages. An empty page ("Records
 * not found.") is success → [].
 */
export async function walletHistory(
  token: string,
  userId: string,
  page: number,
  limit: number = HISTORY_PAGE_SIZE,
): Promise<{ transactions: WalletTxn[]; hasMore: boolean }> {
  const r = await call('api-user-wallets', { user_id: userId, page, limit }, { token });
  if (!r.status) {
    if (EMPTY_MESSAGES.test(r.message)) return { transactions: [], hasMore: false };
    throw new WalletUnavailableError(r.message || 'Your wallet history could not be loaded.');
  }
  const rows = Array.isArray(r.data.wallets) ? (r.data.wallets as Record<string, unknown>[]) : [];
  const transactions = rows.map(toWalletTxn);
  return { transactions, hasMore: transactions.length >= limit };
}

/**
 * Ownership gate for the auth-exempt status endpoint: confirm `cashfreeOrderId` belongs to THIS token
 * owner by matching it against the owner's own wallet rows (api-user-wallets is token-scoped, AKT-IDOR).
 * A freshly created top-up is the newest row, so the first page suffices. Read-only.
 */
export async function userOwnsWalletOrder(token: string, userId: string, cashfreeOrderId: string): Promise<boolean> {
  const id = str(cashfreeOrderId);
  if (!id) return false;
  const r = await call('api-user-wallets', { user_id: userId, page: 1, limit: 50 }, { token });
  if (!r.status) return false;
  const rows = Array.isArray(r.data.wallets) ? (r.data.wallets as Record<string, unknown>[]) : [];
  return rows.some((row) =>
    str(row.cashfree_order_id) === id || str(row.order_id) === id || str(row.transaction_id) === id,
  );
}

/* ------------------------------------------- top-up ------------------------------------------- */

export interface TopupCreated { orderId: string; paymentSessionId: string }

/**
 * api-add-wallet — start a top-up. Writes a status=0 wallet row (NO debit) and mints a Cashfree order.
 * Returns the order id (used later as `cashfree_order_id` to verify) and the payment_session_id to open
 * the SDK. Throws if the backend did not return a usable session.
 */
export async function createTopup(token: string, userId: string, amount: number): Promise<TopupCreated> {
  const r = await call('api-add-wallet', { user_id: userId, amount, type: 'add' }, { token });
  if (!r.status) throw new WalletUnavailableError(r.message || 'That top-up could not be started.');
  const resp = (r.data.order_reponse ?? r.raw.order_reponse) as Record<string, unknown> | undefined; // sic: 'order_reponse' is the production key
  const orderId = str(r.data.order_id ?? r.raw.order_id);
  const paymentSessionId = resp ? str(resp.payment_session_id) : '';
  if (!orderId || !paymentSessionId) throw new WalletUnavailableError('That top-up could not be started.');
  return { orderId, paymentSessionId };
}

/**
 * api-cashfree-payment-status with `type:'wallet'` — the SOLE authority on a top-up. Auth-exempt at the
 * backend, so the BFF route MUST gate ownership first. Returns the backend's own order status
 * (order_reponse.order_status), UNMAPPED; the caller classifies it. Never decides paid/failed here.
 */
export async function topupStatus(cashfreeOrderId: string): Promise<{ state: string; message: string }> {
  const r = await call('api-cashfree-payment-status', { cashfree_order_id: cashfreeOrderId, type: 'wallet' }, { auth: false });
  const resp = (r.raw.order_reponse ?? r.data.order_reponse) as Record<string, unknown> | undefined;
  const state = resp ? str(resp.order_status) : str(r.raw.order_status ?? r.data.order_status);
  return { state: state.toUpperCase(), message: r.message };
}
