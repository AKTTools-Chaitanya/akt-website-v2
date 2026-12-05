/**
 * Account deletion (G3.7) — domain logic, ported from the New App source of truth
 * (akt-nextgen-app `src/api/domain/account.ts` + `legacy/account.ts` @ release/akt-v53-five-workstreams
 * 4f408f7). Pure + framework-free so it is unit-tested. NO deletion rule is invented here; eligibility
 * and the OTP are ALWAYS decided by the backend (api-request-account-deletion).
 *
 * PHASE 1 (this file) covers the REQUEST side only: the discriminated-union outcomes of asking to
 * delete. OTP verification, typed DELETE and the actual deletion arrive in later phases.
 */

/** Where a deletion has got to (server word, rendered verbatim — never inferred). */
export type DeletionState = 'requested' | 'verified' | 'purging' | 'completed' | 'blocked' | 'expired' | 'failed';

/** Why deletion cannot proceed — money or fulfilment, never a technical failure. */
export type DeletionBlockedReason = 'wallet_balance' | 'order_in_progress' | 'payment_in_flight';

export interface DeletionBlocked {
  kind: 'blocked';
  reason: DeletionBlockedReason;
  message: string;
  walletBalance?: number;
  orderIds?: string[];
}

/**
 * The outcome of `api-request-account-deletion`. Most outcomes arrive as `status:false` and are the
 * ANSWER, not a failure — the UI renders each one. Only transport faults and unmodelled/`INVALID`
 * responses are thrown (as DeletionUnavailableError, in the API client).
 */
export type DeletionRequestResult =
  | { kind: 'sent'; ref: string; maskedPhone: string; expiresIn: number }
  | { kind: 'already'; ref: string; state: DeletionState }
  | { kind: 'unavailable'; message: string }   // feature flag off, checked before any OTP/row
  | { kind: 'rate_limited'; message: string }
  | DeletionBlocked;

const DELETION_STATES: readonly DeletionState[] = ['requested', 'verified', 'purging', 'completed', 'blocked', 'expired', 'failed'];
const BLOCKED_REASONS: readonly DeletionBlockedReason[] = ['wallet_balance', 'order_in_progress', 'payment_in_flight'];

export const isDeletionState = (v: unknown): v is DeletionState => typeof v === 'string' && (DELETION_STATES as readonly string[]).includes(v);
export const isBlockedReason = (v: unknown): v is DeletionBlockedReason => typeof v === 'string' && (BLOCKED_REASONS as readonly string[]).includes(v);

/** Short title per blocked reason (New App BLOCKED_TITLES). */
const BLOCKED_TITLES: Record<DeletionBlockedReason, string> = {
  wallet_balance: 'You have a balance in your wallet',
  order_in_progress: 'You have an order on the way',
  payment_in_flight: 'A payment is still being confirmed',
};
export function deletionBlockedTitle(reason: DeletionBlockedReason): string {
  return BLOCKED_TITLES[reason];
}

/**
 * Normalise the backend `details` field. The backend builds it as a PHP associative array, and PHP
 * encodes an EMPTY one as `[]`, not `{}`. An object reader would reject the array, so a live
 * `{"reason":"payment_in_flight","details":[]}` would fall through and reach the customer as a
 * generic error. Collapse an array (or null/undefined) to an empty object in one place.
 */
export function normaliseDeletionDetails(v: unknown): { wallet_balance?: number; order_ids?: string[] } {
  if (v == null || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const out: { wallet_balance?: number; order_ids?: string[] } = {};
  if (o.wallet_balance != null) {
    const n = typeof o.wallet_balance === 'number' ? o.wallet_balance : parseFloat(String(o.wallet_balance));
    if (Number.isFinite(n)) out.wallet_balance = n;
  }
  if (Array.isArray(o.order_ids)) out.order_ids = (o.order_ids as unknown[]).map((x) => String(x)).filter(Boolean);
  return out;
}

/* ============================= Phase 2 — confirm (OTP + typed DELETE) ============================= */

/** A genuine deletion, as the backend reports it (api-confirm-account-deletion success). */
export interface DeletionConfirmed {
  kind: 'deleted';
  ref: string;
  state: DeletionState;
  deletedAt: string | null;   // null in the brief `verified` window before started_on is set
  authRevoked: boolean;       // the server revoked the session inside the call
  retained: string[];         // the categories kept (lawful financial record)
}

/**
 * The outcome of `api-confirm-account-deletion`. Like the request side, every business outcome is a
 * VALUE — only transport faults / unmodelled responses throw (in the API client).
 */
export type DeletionConfirmResult =
  | DeletionConfirmed
  | { kind: 'bad_code'; message: string }   // wrong OTP — the ref is still alive, retry in place
  | { kind: 'restart'; message: string }    // expired / too many attempts / unknown ref — start over
  | DeletionBlocked;                          // gates re-checked at confirm (an order placed since request, etc.)

/**
 * The typed confirmation safeguard. STRICT exact match on uppercase `DELETE` — lowercase, surrounding
 * whitespace and any other text are rejected. This is a CLIENT-ONLY safeguard; the word is NEVER sent
 * to the backend (the contract takes only deletion_ref + otp).
 */
export const DELETE_WORD = 'DELETE';
export function isTypedConfirmationValid(input: string): boolean {
  return input === DELETE_WORD;
}
