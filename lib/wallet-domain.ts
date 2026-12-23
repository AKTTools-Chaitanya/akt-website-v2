import { formatINR } from './price';

/**
 * Wallet domain logic — the money-integrity core, ported from the New App source of truth
 * (src/api/domain/wallet.ts @ release/akt-v53-five-workstreams 4f408f7). Pure + framework-free so every
 * rule here is unit-tested. NO wallet business rule is invented; this mirrors the app exactly.
 *
 * Ledger status (akt_wallet_tbl.status): 0 = written/unsettled, 1 = settled, 2 = released.
 * The gateway column (cashfree_order_status) is consulted for ONE thing only: distinguishing a
 * genuinely failed top-up from one the customer simply has not finished.
 */

export type WalletTxnStatus = 'successful' | 'pending' | 'failed' | 'held' | 'released' | 'refunded';

export const WALLET_TXN_LABEL: Record<WalletTxnStatus, string> = {
  successful: 'Successful',
  pending: 'Pending',
  failed: 'Failed',
  held: 'On hold',
  // AKT-RELLABEL: a released hold reserved money for an order that never completed — nothing was ever
  // charged, so it is "Not charged", NEVER "Refunded". A real refund is a SEPARATE credit row.
  released: 'Not charged',
  refunded: 'Refunded',
};

/**
 * Tone classes (same design tokens as the order StatusBadge). Colour carries the same meaning as the
 * label and never stands alone. Released AND refunded are deliberately neutral (no success/danger hue).
 */
export const WALLET_TONE_CLASS: Record<WalletTxnStatus, string> = {
  successful: 'bg-success-soft text-success',
  pending: 'bg-signal-soft text-signal',
  held: 'bg-signal-soft text-signal',
  failed: 'bg-brand-50 text-brand',
  released: 'bg-surface-strong text-ink-soft',
  refunded: 'bg-surface-strong text-ink-soft',
};

const REFUND_REMARK = /amount refund for the order/i;
const GATEWAY_FAILED = /^(FAILED|EXPIRED|TERMINATED|CANCELLED)$/i;

/** Derive the ledger status from the wallet's OWN columns (+ gateway only to split failed vs pending). */
export function walletTxnStatus(type: string, status: string, gateway: string | null, remarks: string): WalletTxnStatus {
  if (type === 'add' && REFUND_REMARK.test(remarks)) return 'refunded';
  switch (status) {
    case '1': return 'successful';
    case '2': return 'released'; // the reservation was lifted; no money ever moved
    default:
      if (type === 'minus') return 'held';
      return GATEWAY_FAILED.test(String(gateway ?? '')) ? 'failed' : 'pending';
  }
}

export interface WalletTxn {
  id: string;
  direction: 'credit' | 'debit';
  amount: number;            // rupees, absolute
  status: WalletTxnStatus;
  label: string;
  remarks: string;
  reference: string;
  orderId: string | null;
  createdAt: string;
}

/** Only a SETTLED (successful) row shows a signed amount; everything else is unsigned (muted). */
export function amountSign(t: Pick<WalletTxn, 'status' | 'direction'>): '' | '+' | '−' {
  if (t.status !== 'successful') return '';
  return t.direction === 'credit' ? '+' : '−';
}

/* --------------------------------- top-up verification outcome --------------------------------- */

export type TopupOutcome = 'paid' | 'pending' | 'failed';

/**
 * Map the backend order status (order_reponse.order_status) to a top-up outcome. PAID is the ONLY
 * success. An empty/ACTIVE/unreadable status stays PENDING — a top-up is NEVER shown as failed on an
 * inconclusive verification. Only an explicit terminal failure (EXPIRED/TERMINATED/CANCELLED/FAILED,
 * i.e. anything that is neither PAID nor ACTIVE/empty) reads as failed.
 */
export function classifyTopupState(state: string): TopupOutcome {
  const s = String(state ?? '').trim();
  if (/^PAID$/i.test(s)) return 'paid';
  if (s === '' || /^ACTIVE$/i.test(s)) return 'pending';
  return 'failed';
}

/* --------------------------------- resumable (in-flight) top-up --------------------------------- */

/** Minutes a just-created top-up stays worth auto-resuming on screen entry. Matches the backend hold
 *  sweeper cadence (≤60 min, config/akt_whold.php); a pending row older than this is a genuinely
 *  abandoned top-up and is left as ordinary history, never auto-resumed. */
export const RESUMABLE_TOPUP_WINDOW_MS = 30 * 60_000;

/**
 * The newest UNSETTLED top-up still worth resuming when the wallet screen (re)mounts — i.e. the latest
 * `pending` CREDIT row created within {@link RESUMABLE_TOPUP_WINDOW_MS}. This is how a browser refresh,
 * a navigate-away-and-return, or a reopen recovers an in-flight top-up WITHOUT any new backend surface:
 * the pending row is already on the history page (api-user-wallets), and its `reference` is the Cashfree
 * order id the status endpoint verifies against. Pure + total — unit-tested.
 *
 * `history` is newest-first, so the first qualifying row is the latest. Only `add` rows (credits) can be
 * a resumable top-up; a `held` debit is never one. A row whose timestamp cannot be parsed is treated as
 * resumable (the newest-row signal stands) rather than silently dropped. NEVER returns a settled row, so
 * money is never presented as spendable from here — the available balance stays the server's figure.
 */
export function findResumableTopup(
  history: WalletTxn[],
  now: number = Date.now(),
  withinMs: number = RESUMABLE_TOPUP_WINDOW_MS,
): WalletTxn | null {
  for (const t of history) {
    if (t.direction !== 'credit' || t.status !== 'pending') continue;
    const ts = Date.parse((t.createdAt || '').replace(' ', 'T'));
    if (Number.isFinite(ts) && now - ts > withinMs) continue; // too old → abandoned, leave as history
    return t;
  }
  return null;
}

/* --------------------------------- top-up amount validation --------------------------------- */
// Client-enforced because the server validates only `amount: required`. Whole rupees (INT column).

export const TOPUP_MIN = 1;
export const TOPUP_MAX = 200000;
export type TopupAmount = { ok: true; amount: number } | { ok: false; error: string };

export function validateTopupAmount(raw: string): TopupAmount {
  const t = (raw ?? '').trim();
  if (t === '') return { ok: false, error: 'Enter an amount.' };
  if (!/^[0-9]+$/.test(t)) return { ok: false, error: 'Enter a whole rupee amount — no paise or symbols.' };
  const amount = Number(t);
  if (!Number.isSafeInteger(amount)) return { ok: false, error: 'That amount is too large.' };
  if (amount < TOPUP_MIN) return { ok: false, error: `Enter at least ${formatINR(TOPUP_MIN)}.` };
  if (amount > TOPUP_MAX) return { ok: false, error: `You can add up to ${formatINR(TOPUP_MAX)} at a time.` };
  return { ok: true, amount };
}

/* --------------------------------- single-flight latch --------------------------------- */

/**
 * A synchronous busy latch. React state updates on the next render, so two clicks in one frame could
 * both pass a state-based guard and create two top-ups / two verifications. This latch flips
 * synchronously, so the second concurrent `run` is dropped (returns undefined) until the first settles.
 */
export interface SingleFlight {
  readonly busy: boolean;
  run<T>(fn: () => Promise<T>): Promise<T | undefined>;
}
export function makeSingleFlight(): SingleFlight {
  let busy = false;
  return {
    get busy() { return busy; },
    async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
      if (busy) return undefined;
      busy = true;
      try { return await fn(); } finally { busy = false; }
    },
  };
}
