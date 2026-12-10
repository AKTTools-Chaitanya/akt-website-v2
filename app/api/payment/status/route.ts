import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { readIdentity, markIdentityTerminal } from '@/lib/checkout-identity';
import { paymentStatus, CheckoutUnavailableError } from '@/lib/checkout-api';

/**
 * Payment status — the READ boundary over api-cashfree-payment-status (the sole authority on PAID).
 *
 * SECURITY (the biggest new control): the backend endpoint is AUTH-EXEMPT, so this route gates
 * ownership — it will only report on the order stored in THIS session's signed checkout identity.
 * A browser cannot poll an arbitrary customer's order. Status is keyed on the AKT order_id.
 *
 * PHASE 5B BOUNDARY — what this deliberately does NOT do:
 *   - it does not map a Cashfree SDK callback to a verdict (that map is deferred until the
 *     human-driven sandbox pass, Phase 5A.2 §10);
 *   - it does not declare FAILED/USER_DROPPED (a cancellation or USER_DROPPED is never failure);
 *   - it does not terminate or release anything (no drop action this phase).
 * It reports only the backend's own order-level status, which the backend alone sets.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const orderId = (req.nextUrl.searchParams.get('order_id') ?? '').trim();
  if (!orderId) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Missing order id.' }, { status: 422, headers: NO_STORE });

  // Ownership gate: the order must be the one this session created (signed identity cookie), bound to
  // this authenticated user (F7) and not expired. A valid signature is NOT treated as auth — the
  // session check above is separate.
  const identity = readIdentity(String(session.user.id));
  if (!identity || identity.orderId !== orderId) {
    return NextResponse.json({ ok: false, code: 'forbidden', message: 'This order is not available in your session.' }, { status: 403, headers: NO_STORE });
  }

  try {
    const { orderStatus } = await paymentStatus(orderId);
    const paid = orderStatus === 'PAID'; // backend-authoritative; the ONLY positive-payment signal
    const terminal = orderStatus === 'TERMINATED' || orderStatus === 'EXPIRED';
    // AKT-TERMUI (New-App parity): a BACKEND-authoritative terminal verdict (TERMINATED/EXPIRED — the
    // New App's gatewayTerminal/gatewayUnpayable) FLAGS this session's checkout identity terminal, so the
    // NEXT same-basket checkout mints a FRESH client_order_ref instead of reusing a dead order (which the
    // backend answers with no payment session → the "payment not started" dead-end seen in the field).
    // Backend-authoritative and ownership-gated (identity.orderId === orderId, checked above); PAID is
    // never terminal, so a paid order is never flagged. The identity is only FLAGGED, never cleared — a
    // PAID order keeps its identity here so PurchaseTracker can still re-read this status and fire once.
    if (terminal) markIdentityTerminal(orderId, String(session.user.id));
    return NextResponse.json(
      {
        ok: true,
        data: {
          order_id: orderId,
          order_status: orderStatus,     // raw, unmapped — the backend's own word
          paid,                          // == order_status PAID (not a client verdict)
          pending: orderStatus === 'ACTIVE', // still payable / resumable
          terminal,
        },
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'status_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[payment/status]', err instanceof Error ? err.message : err);
    // An unreadable status is NOT a failure — the client must treat it as "unknown", never "failed".
    return NextResponse.json({ ok: false, code: 'status_unavailable', message: 'Could not read the payment status just now.' }, { status: 502, headers: NO_STORE });
  }
}
