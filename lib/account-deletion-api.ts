import { config } from './config';
import {
  isBlockedReason, isDeletionState, normaliseDeletionDetails,
  type DeletionRequestResult, type DeletionConfirmResult,
} from './account-deletion-domain';

/**
 * Server-side ACCOUNT DELETION client (G3.7 Phase 1) over the shared New-App react-api, ported from
 * the New App source of truth (akt-nextgen-app `src/api/legacy/account.ts` @ 4f408f7).
 *
 * CONTRACT (verified from New-App source + the deployed backend User.php::requestaccountdeletion_post,
 * live read-only probes 2026-12-05):
 *   api-request-account-deletion  POST (empty body) + raw token
 *     success  -> {status:true, deletion_ref, masked_phone, otp_expires_in}
 *     already  -> {status:true, deletion_ref, already_confirmed:true, state}
 *     blocked  -> {status:false, blocked:true, reason, message, details, support_url}
 *     disabled -> {status:false, code:'disabled', message}
 *     limited  -> {status:false, code:'rate_limited', message}
 *
 * Ownership is TOKEN-bound server-side (AKT-IDOR): the BFF forwards only the validated session token,
 * and NO customer identity is ever sent. The feature flag (app_account_deletion) and every eligibility
 * gate are enforced by the backend; this client never decides them.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};

export class DeletionUnavailableError extends Error {
  constructor(message = 'Account deletion is temporarily unavailable.') {
    super(message);
    this.name = 'DeletionUnavailableError';
  }
}

/**
 * Pure classifier for a raw `api-request-account-deletion` envelope → a modelled outcome. Exported so
 * the exact contract is unit-tested without a network. Throws DeletionUnavailableError for an
 * unmodelled `status:false` (e.g. an expired token's "Unauthorized access.") or schema drift — the
 * caller treats a throw as a genuine fault, and every modelled business outcome as a value.
 */
export function parseDeletionRequest(raw: unknown): DeletionRequestResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  // Blocked: money/fulfilment gate. An order placed between request and confirm also lands here.
  if (r.status === false && r.blocked === true && isBlockedReason(r.reason)) {
    const d = normaliseDeletionDetails(r.details);
    return { kind: 'blocked', reason: r.reason, message: str(r.message), walletBalance: d.wallet_balance, orderIds: d.order_ids };
  }

  // Coded, non-fault outcomes.
  if (r.status === false && r.code === 'disabled') return { kind: 'unavailable', message: str(r.message) };
  if (r.status === false && r.code === 'rate_limited') return { kind: 'rate_limited', message: str(r.message) };

  if (r.status === true) {
    const ref = str(r.deletion_ref);
    if (ref.length < 8) throw new DeletionUnavailableError('Account deletion could not be started.'); // schema drift
    if (r.already_confirmed === true) {
      return { kind: 'already', ref, state: isDeletionState(r.state) ? r.state : 'purging' };
    }
    return { kind: 'sent', ref, maskedPhone: str(r.masked_phone), expiresIn: num(r.otp_expires_in) || 600 };
  }

  // Anything else that is status:false (an expired token, a missing account) is a genuine failure.
  throw new DeletionUnavailableError(str(r.message) || 'Account deletion could not be started.');
}

/**
 * api-request-account-deletion — ask to delete the TOKEN OWNER's account. Sends an OTP to the
 * registered phone when the account is eligible and the feature is on. Body carries NO identity (the
 * server derives it from the token). Guarded by the write-guard so it can never fire an OTP/SMS from a
 * read-only/prod-pointed dev environment.
 */
export async function requestAccountDeletion(token: string): Promise<DeletionRequestResult> {
  if (config.readOnly) {
    throw new Error('[read-only guard] Blocked account write "api-request-account-deletion" — API_READ_ONLY is on. Point at staging.');
  }
  let json: unknown;
  try {
    const res = await fetch(`${config.apiBase}/api-request-account-deletion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: token }, // RAW token; no identity
      body: '',
      cache: 'no-store',
    });
    json = await res.json();
  } catch (err) {
    console.error('[account-deletion] api-request-account-deletion → fetch failed:', err instanceof Error ? err.message : err);
    throw new DeletionUnavailableError();
  }
  return parseDeletionRequest(json);
}

/* ============================= confirm (api-confirm-account-deletion) ============================= */

/**
 * Pure classifier for a raw `api-confirm-account-deletion` envelope → a modelled outcome. Mirrors the
 * New App legacyAccount.confirmDeletion. Throws DeletionUnavailableError on an unmodelled status:false
 * or schema drift.
 *
 *   blocked   — gates re-checked at confirm (an order placed since the request)
 *   otp_invalid                 → bad_code (ref still alive, retry in place)
 *   otp_expired | ref_unknown   → restart  (ref retired server-side, start over)
 *   status:true                 → deleted  (deletion_ref, state, deleted_at, auth_revoked, retained[])
 */
export function parseDeletionConfirm(raw: unknown): DeletionConfirmResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  if (r.status === false && r.blocked === true && isBlockedReason(r.reason)) {
    const d = normaliseDeletionDetails(r.details);
    return { kind: 'blocked', reason: r.reason, message: str(r.message), walletBalance: d.wallet_balance, orderIds: d.order_ids };
  }
  if (r.status === false && r.code === 'otp_invalid') return { kind: 'bad_code', message: str(r.message) };
  if (r.status === false && (r.code === 'otp_expired' || r.code === 'ref_unknown')) return { kind: 'restart', message: str(r.message) };

  if (r.status === true) {
    return {
      kind: 'deleted',
      ref: str(r.deletion_ref),
      state: isDeletionState(r.state) ? r.state : 'purging',
      deletedAt: r.deleted_at == null ? null : str(r.deleted_at),
      authRevoked: r.auth_revoked === true,
      retained: Array.isArray(r.retained) ? (r.retained as unknown[]).map(str).filter(Boolean) : [],
    };
  }

  throw new DeletionUnavailableError(str(r.message) || 'Account deletion could not be confirmed.');
}

/**
 * api-confirm-account-deletion — verify the OTP and (on success) revoke access + start the purge.
 * Body carries ONLY deletion_ref + otp (NO identity, NO typed-DELETE word). Idempotent on the ref
 * server-side. Behind the write guard. The caller MUST NOT auto-retry a success.
 */
export async function confirmAccountDeletion(token: string, input: { ref: string; otp: string }): Promise<DeletionConfirmResult> {
  if (config.readOnly) {
    throw new Error('[read-only guard] Blocked account write "api-confirm-account-deletion" — API_READ_ONLY is on. Point at staging.');
  }
  let json: unknown;
  try {
    const form = new URLSearchParams();
    form.append('deletion_ref', input.ref);
    form.append('otp', input.otp);
    const res = await fetch(`${config.apiBase}/api-confirm-account-deletion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: token }, // RAW token; no identity
      body: form.toString(),
      cache: 'no-store',
    });
    json = await res.json();
  } catch (err) {
    console.error('[account-deletion] api-confirm-account-deletion → fetch failed:', err instanceof Error ? err.message : err);
    throw new DeletionUnavailableError();
  }
  return parseDeletionConfirm(json);
}
