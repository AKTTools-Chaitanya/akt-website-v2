import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { readIdentity, markIdentityTerminal } from '@/lib/checkout-identity';
import { dropTransaction, CheckoutUnavailableError } from '@/lib/checkout-api';
import { parse, droppedTxnBody } from '@/lib/validate';

/**
 * Dropped-transaction boundary (D1 — New-App parity) over the AUTHED shared
 * `api-dropped-cashfree-transactions`. It resolves a DROPPED Cashfree attempt: the backend terminates
 * the gateway order and, only once it has independently confirmed the order is unpayable, releases any
 * wallet hold — so a demonstrably-dropped V2 order (and its held wallet money) is freed PROMPTLY rather
 * than only when the shared sweeper next runs.
 *
 * SECURITY: the order id is client-supplied, so this route gates OWNERSHIP exactly like
 * /api/payment/status — it will only act on the order stored in THIS session's signed checkout
 * identity (bound to the authenticated user, F7). A browser cannot drop/terminate an arbitrary order.
 *
 * SAFETY — this does NOT change the payment lifecycle:
 *   - the backend owns every verdict; this route forwards the token + {order_id, status} and returns
 *     the backend's own strictly-true answer. It never marks anything PAID/FAILED here.
 *   - the client sends RECONCILE (asserts nothing — the backend re-reads Cashfree and acts only on a
 *     terminal order with no attempt that could still settle), so a pending attempt stays ACTIVE and a
 *     late SUCCESS always wins. FAILED/USERDROPPED are accepted for contract parity.
 *   - under API_READ_ONLY the shared-API client blocks this write (it is not a read), same as submit.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(droppedTxnBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;

  // Ownership gate: the order must be the one this session created (signed identity cookie), bound to
  // this authenticated user and not expired — identical to the payment-status read boundary.
  const identity = readIdentity(String(session.user.id));
  if (!identity || identity.orderId !== parsed.value.order_id) {
    return NextResponse.json({ ok: false, code: 'forbidden', message: 'This order is not available in your session.' }, { status: 403, headers: NO_STORE });
  }

  try {
    const result = await dropTransaction(session.token, parsed.value.order_id, parsed.value.status);
    // AKT-TERMUI (New-App parity, the drop-reply path): the terminate endpoint sets `order_terminal`
    // ONLY after its own independent re-read of Cashfree confirms the order is terminal with no attempt
    // that could still settle. That is backend-authoritative, so FLAG this session's identity terminal —
    // the next same-basket checkout then mints a fresh client_order_ref. This catches the common case
    // the status read misses: the gateway was read BEFORE the terminate ran, so it still looked live.
    if (result.terminal) markIdentityTerminal(parsed.value.order_id, String(session.user.id));
    return NextResponse.json({ ok: true, data: result }, { headers: NO_STORE });
  } catch (err) {
    // dropTransaction already swallows its own faults into an `unreachable` result, so a throw here is
    // the read-only guard (write blocked) or an unexpected fault. Never a payment failure — report a
    // benign "not confirmed" so the client leaves the order open for a later read/sweeper.
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'drop_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[checkout/dropped POST]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'drop_unavailable', message: 'Could not resolve the dropped payment just now.' }, { status: 502, headers: NO_STORE });
  }
}
