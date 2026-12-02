'use client';

import { config } from './config';

/**
 * Cashfree Web SDK (v3, via @cashfreepayments/cashfree-js) launch boundary — G2.2.
 *
 * Verified contract (docs/architecture/phase-5-cashfree-web-sdk-sandbox-verification-2026-12-01.md):
 *   - `load({ mode })` returns the Cashfree instance; `instance.checkout({ paymentSessionId,
 *     redirectTarget: '_modal' })` opens an in-page modal and RETURNS A PROMISE THAT **RESOLVES**
 *     (it never rejects) with `{ error? | redirect? | paymentDetails? }`.
 *   - A user cancel RESOLVES with `error.code === 'payment_aborted'` (`incomplete_request_error`) —
 *     the Web SDK's vocabulary, DIFFERENT from the RN SDK's `action_cancelled`.
 *   - `_modal` needs no backend change (no return_url/order_meta). Card/netbanking open a child
 *     popup; UPI shows an inline QR.
 *
 * SAFETY: the SDK result is ADVISORY ONLY. Nothing here decides PAID/FAILED — not even a
 * `paymentDetails` object. Every outcome (success-looking, cancel, redirect, error, ambiguous) is
 * resolved the same way: the caller re-verifies against the backend `/api/payment/status`, which is
 * the sole authority. This module only classifies the SDK's own response shape so the UI can show
 * the right *interim* copy while it verifies.
 */

export type CashfreeMode = 'sandbox' | 'production';

export function cashfreeMode(): CashfreeMode {
  return config.cashfreeMode;
}

/**
 * The SDK's resolved shape, normalised. NONE of these is a payment verdict — `details` is NOT "paid".
 *   - `details`  : resolved with `paymentDetails` (SDK thinks a method completed) → STILL VERIFY.
 *   - `aborted`  : resolved with `error` whose code is a user cancel/abort → not failure; order stays ACTIVE.
 *   - `error`    : resolved with `error` of some other code → advisory only; VERIFY (may still be ACTIVE).
 *   - `redirect` : resolved with `redirect` → the flow left/returned; VERIFY.
 *   - `unknown`  : resolved with an unrecognised shape → VERIFY.
 *   - `sdk_error`: `load()`/`checkout()` threw or the session was unusable → the SDK never ran; VERIFY anyway.
 */
export type SdkOutcomeKind = 'details' | 'aborted' | 'error' | 'redirect' | 'unknown' | 'sdk_error';

export interface SdkOutcome {
  kind: SdkOutcomeKind;
  /** error.code when present (e.g. 'payment_aborted'), else undefined. */
  code?: string;
  /** error.type when present (e.g. 'incomplete_request_error'). */
  type?: string;
  /** a short message for logs/UI diagnostics only — never a verdict. */
  message?: string;
}

/** Web-SDK cancel/abort codes — a cancel is NOT a payment failure and NEVER terminates the order. */
const ABORT_CODES = new Set(['payment_aborted']);
const ABORT_TYPES = new Set(['incomplete_request_error']);

/**
 * Classify the object `checkout()` resolves with (or throws). Pure + total — safe on any input
 * shape, since the SDK response is not under our control. Never throws.
 */
export function classifySdkResult(result: unknown): SdkOutcome {
  if (result && typeof result === 'object') {
    const r = result as Record<string, unknown>;

    if (r.error && typeof r.error === 'object') {
      const e = r.error as Record<string, unknown>;
      const code = typeof e.code === 'string' ? e.code : undefined;
      const type = typeof e.type === 'string' ? e.type : undefined;
      const message = typeof e.message === 'string' ? e.message : undefined;
      const isAbort = (code !== undefined && ABORT_CODES.has(code)) || (type !== undefined && ABORT_TYPES.has(type));
      return { kind: isAbort ? 'aborted' : 'error', code, type, message };
    }
    // `paymentDetails` means the SDK believes a method completed — we DO NOT trust it; we verify.
    if (r.paymentDetails != null) return { kind: 'details' };
    if (r.redirect != null) return { kind: 'redirect' };
    return { kind: 'unknown' };
  }
  // A null/undefined/primitive resolution (seen when a modal simply closes) → verify.
  return { kind: 'unknown' };
}

/**
 * Open the Cashfree modal for a backend-minted payment session and resolve to a normalised
 * {@link SdkOutcome}. NEVER throws and NEVER decides payment — the caller must then poll the backend
 * status regardless of the outcome. `mode` defaults to the configured mode (sandbox unless the build
 * explicitly set production).
 */
export async function launchCashfreeCheckout(paymentSessionId: string, mode: CashfreeMode = cashfreeMode()): Promise<SdkOutcome> {
  if (!paymentSessionId) return { kind: 'sdk_error', message: 'missing payment session id' };
  try {
    const { load } = await import('@cashfreepayments/cashfree-js');
    const cashfree = await load({ mode });
    const result = await cashfree.checkout({ paymentSessionId, redirectTarget: '_modal' });
    return classifySdkResult(result);
  } catch (err) {
    // Init error, launch error, popup-handling error, or an unusable session — the SDK did not yield
    // a verdict. This is NOT a payment failure; the backend status is still authoritative.
    return { kind: 'sdk_error', message: err instanceof Error ? err.message : 'cashfree sdk error' };
  }
}
