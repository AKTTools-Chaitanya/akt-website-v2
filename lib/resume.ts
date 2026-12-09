/**
 * AKT-RESUME-ELIG — the one fail-closed gate asked before re-opening a Cashfree session for an existing
 * order (from the Orders page, or a resumed checkout). Ported from the New App source of truth
 * (`src/api/domain/orders.ts` → `resumeEligibility`, test `resumeEligibility.test.ts`, AKT-RESUME-ELIG
 * 2026-10-22). Pure — no React, no network — so it is tested directly rather than through screens.
 *
 * The invariant that matters more than any single case: **nothing we cannot positively establish may
 * ever come back `ok: true`.** The ordering is the fail-closed guarantee: settled (paid) beats blocked,
 * blocked beats expired, an unparseable/absent session is a refusal, an unreadable reply is a refusal.
 *
 * Identity note (carried from the New App): `ok: true` is NOT proof that this input describes the order
 * you asked about — `api-view-order` carries no order id of its own; that guarantee comes from the
 * owner-scoped, order-id-keyed request plus the caller's own current-order check.
 *
 * WIRING GAP (V2, honest): V2's `mapOrderDetail` (`lib/orders-api.ts`) does not yet read the resume
 * fields from `api-view-order` (Cashfree `payment_session_id` / `order_expiry_time` / a server block
 * reason). This gate is therefore ready and fully tested, but not yet fed by a live V2 order; the
 * resume-from-Orders browser flow (Phase C) will populate `ResumeInput` and call this.
 */

export type OrderLane = 'paid' | 'unpaid';

/** The minimal resume-relevant shape of a mapped order detail. */
export interface ResumeInput {
  lane: OrderLane;
  /** Cashfree `payment_session_id` to re-open, or null when the server withheld / the order is old. */
  resumeSessionId: string | null;
  /** Cashfree `order_expiry_time`; past it (or unparseable) the session is dead. */
  resumeExpiresAt: string | null;
  /** The server's own refusal wording (today only stock), carried through verbatim, or null. */
  resumeBlockedReason: string | null;
}

export type ResumeEligibility =
  | { ok: true; sessionId: string }
  /** off the unpaid lane: paid, or otherwise settled. Never re-open a sheet for it. */
  | { ok: false; reason: 'settled' }
  /** the server withheld the session — today only for stock. `message` is its own wording. */
  | { ok: false; reason: 'blocked'; message: string }
  /** Cashfree's own `order_expiry_time` has passed, or could not be parsed. */
  | { ok: false; reason: 'expired' }
  /** unpaid and unblocked, but no session to re-open (older order, or the server flag is off). */
  | { ok: false; reason: 'no-session' }
  /** nothing usable came back at all. */
  | { ok: false; reason: 'unreadable' };

export function resumeEligibility(
  d: ResumeInput | null | undefined,
  now: number = Date.now(),
): ResumeEligibility {
  if (!d) return { ok: false, reason: 'unreadable' };
  if (d.lane !== 'unpaid') return { ok: false, reason: 'settled' };
  const blocked = (d.resumeBlockedReason ?? '').trim();
  if (blocked) return { ok: false, reason: 'blocked', message: blocked };
  if (d.resumeExpiresAt) {
    const at = Date.parse(d.resumeExpiresAt);
    /* an unparseable expiry is treated as expired: we cannot show it is still live */
    if (Number.isNaN(at) || at <= now) return { ok: false, reason: 'expired' };
  }
  const session = (d.resumeSessionId ?? '').trim();
  if (!session) return { ok: false, reason: 'no-session' };
  return { ok: true, sessionId: session };
}
