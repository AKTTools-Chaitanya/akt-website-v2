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
 *   - `closed`   : the modal was removed from the DOM (customer closed/left the sheet) before `checkout()`
 *                  resolved → NOT a verdict, NOT a failure; the order stays ACTIVE/resumable; VERIFY.
 */
export type SdkOutcomeKind = 'details' | 'aborted' | 'error' | 'redirect' | 'unknown' | 'sdk_error' | 'closed';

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
 * Map an SDK outcome to the DROP vocabulary for an UNRESOLVED attempt (New-App parity). EVERY web-SDK
 * return reconciles — RECONCILE asserts nothing; the backend re-reads Cashfree itself and terminates
 * only an order with no attempt that could still settle.
 *
 * WHY NOT USERDROPPED (AKT-UPIBACK 2026-12-19, docs/incidents/V2_UPI_BACK_WALLET_RESTORATION_2026-12-19.md).
 * The Web SDK resolves BOTH a deliberate sheet dismissal AND a mere UPI-app round-trip (customer
 * selected UPI, left to the UPI app, pressed Back) as the SAME `error.code === 'payment_aborted'` →
 * `aborted`. It cannot tell them apart. The New App CAN: its native layer distinguishes an SDK
 * `cancelled` verdict (sheet Back) from a no-verdict external-app return, and sends the asserting
 * `USERDROPPED`/`FAILED` vocabulary ONLY for the former — a UPI-app return is the no-verdict case and
 * reconciles with RECONCILE (nextGenApp CheckoutContext.tsx AKT-RCNCL; api/services/checkout.ts
 * `reconcile`). Mapping `aborted` → USERDROPPED therefore mis-classified the common UPI-back as a
 * definitive cancel: it let the backend terminate an order that was still payable and flagged this
 * session's identity terminal, so the identical-basket checkout minted a fresh ref and DROPPED the
 * restored wallet. Because the web SDK cannot prove a definitive cancel, V2 never asserts one — it
 * always RECONCILEs, which keeps a still-settleable order ACTIVE and the wallet applied, exactly the
 * New App's UPI-app path.
 *
 * TRADE-OFF: a genuinely abandoned sheet (truly no further attempt) no longer gets an immediate
 * USERDROPPED-triggered hold release; its wallet hold waits for the backend's own re-read or the
 * existing ≤60-min sweeper (config/akt_whold.php) — identical to the New App's UPI-app return, so this
 * is parity, not a regression. No new reservation/release logic is introduced.
 *
 * Signature keeps `USERDROPPED` in the return type for contract parity with the shared
 * `api-dropped-cashfree-transactions` endpoint (which still accepts it), though V2 no longer emits it.
 * Pure + total; the caller uses it ONLY after the authoritative backend poll (so a paid attempt is
 * never dropped).
 */
export function dropStatusForSdk(_kind: SdkOutcomeKind): 'RECONCILE' | 'USERDROPPED' {
  return 'RECONCILE';
}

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
/**
 * The DOM container the Cashfree v3 `_modal` injects into `document.body` while the sheet is open,
 * and REMOVES when the sheet closes. [VERIFIED live, 2026-12-03.] Its removal is the reliable
 * "the sheet closed" signal that does not depend on the `checkout()` promise (a residual hidden
 * cashfree iframe can linger after close, so the iframe is NOT a close signal — the container is).
 */
export const MODAL_CONTAINER_ID = 'cashfree-modal-container';

/**
 * Pure present→absent transition tracker (no DOM dependency, so it is unit-testable). Seed it with a
 * presence check; call {@link DisappearTracker.step} on each mutation — it returns `true` exactly once,
 * on the first transition from "has appeared" to "now absent". A never-appeared element never trips it.
 */
export interface DisappearTracker { step(): boolean; readonly appeared: boolean; }
export function makeDisappearTracker(isPresent: () => boolean): DisappearTracker {
  let appeared = isPresent();
  return {
    step(): boolean {
      const now = isPresent();
      if (!appeared) { if (now) appeared = true; return false; }
      return !now; // was present at least once, now gone → the disappearance happened
    },
    get appeared() { return appeared; },
  };
}

type Cancelable<T> = Promise<T> & { cancel: () => void };

/**
 * Resolves `{ kind: 'closed' }` once the Cashfree modal container is removed from the DOM — i.e. the
 * customer closed/left the sheet (the `checkout()` promise is NOT relied on, because the hosted
 * `_modal` can leave it pending on close). Never rejects. `cancel()` stops observing. In a non-DOM
 * environment it resolves `{ kind: 'unknown' }` immediately (harmless — the caller verifies the backend).
 */
function waitForModalClose(): Cancelable<SdkOutcome> {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !document.body) {
    // Off-DOM (SSR / unit tests): never settle, so the SDK promise alone decides the race (original
    // behaviour). The detector is a browser-only enhancement; it must not win a race it can't observe.
    return Object.assign(new Promise<SdkOutcome>(() => {}), { cancel() {} });
  }
  const tracker = makeDisappearTracker(() => !!document.getElementById(MODAL_CONTAINER_ID));
  let obs: MutationObserver | null = null;
  let settle!: (o: SdkOutcome) => void;
  const p = new Promise<SdkOutcome>((res) => { settle = res; });
  obs = new MutationObserver(() => { if (tracker.step()) { obs?.disconnect(); obs = null; settle({ kind: 'closed' }); } });
  obs.observe(document.body, { childList: true, subtree: true });
  return Object.assign(p, { cancel() { obs?.disconnect(); obs = null; } });
}

/**
 * Open the Cashfree modal for a backend-minted payment session and resolve to a normalised
 * {@link SdkOutcome}. NEVER throws and NEVER decides payment — the caller MUST then poll the backend
 * status regardless of the outcome.
 *
 * ROBUST EXIT: the hosted v3 `checkout({redirectTarget:'_modal'})` promise does **not reliably
 * resolve when the customer closes the sheet** (verified live 2026-12-03: it can stay pending, which
 * previously left Checkout stuck on "Opening secure payment…"). So we race the SDK promise against a
 * DOM close-detector (the modal container being removed). Whichever fires first ends the wait — and
 * since the caller re-verifies `/api/payment/status` either way, a `closed`/`aborted`/`details`
 * outcome is only advisory. `mode` defaults to the configured mode.
 */
export async function launchCashfreeCheckout(paymentSessionId: string, mode: CashfreeMode = cashfreeMode()): Promise<SdkOutcome> {
  if (!paymentSessionId) return { kind: 'sdk_error', message: 'missing payment session id' };
  const closed = waitForModalClose();
  try {
    const { load } = await import('@cashfreepayments/cashfree-js');
    const cashfree = await load({ mode });
    const sdk: Promise<SdkOutcome> = cashfree
      .checkout({ paymentSessionId, redirectTarget: '_modal' })
      .then(classifySdkResult)
      .catch((err: unknown) => ({ kind: 'sdk_error', message: err instanceof Error ? err.message : 'cashfree sdk error' }) as SdkOutcome);
    // First of: the SDK resolving (success/cancel/redirect/error) OR the modal being closed by the user.
    const outcome = await Promise.race([sdk, closed]);
    return outcome;
  } catch (err) {
    // Init/launch/popup/session error — the SDK did not yield a verdict. NOT a payment failure; the
    // backend status is still authoritative.
    return { kind: 'sdk_error', message: err instanceof Error ? err.message : 'cashfree sdk error' };
  } finally {
    closed.cancel(); // stop observing in every path (SDK won the race, or we threw)
  }
}
