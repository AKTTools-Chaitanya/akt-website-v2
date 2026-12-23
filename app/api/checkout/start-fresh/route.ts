import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { readIdentity, clearIdentity } from '@/lib/checkout-identity';
import { getOrderDetail } from '@/lib/orders-api';

/**
 * AKT-PAIDFRESH — release a SETTLED order's checkout identity so the customer can start a new order.
 *
 * WHY. A PAID order is deliberately NEVER flagged terminal (a paid order is not terminal — see
 * lib/checkout-identity `markIdentityTerminal`), so its identity cookie keeps /api/checkout/resume and
 * /api/checkout/outstanding returning it for the whole 2h cookie TTL. Checkout then renders the
 * "already paid — Your pending order" ResumePanel IN PLACE OF the form, and that panel's
 * "Start a new order" button — tapped precisely to buy something else — previously went to /cart
 * WITHOUT releasing the identity, so the next checkout re-showed the same paid order. The net effect was
 * a post-payment checkout LOCKOUT that lasted until the cookie expired. This endpoint releases the
 * identity ON THAT ONE EXPLICIT ACTION, so the next checkout starts a fresh order.
 *
 * SAFETY / SCOPE:
 *   - Clears ONLY when the stored order is confirmed PAID, re-read via the owner-scoped api-view-order
 *     (AKT-IDOR). It NEVER abandons an unpaid order's identity: clearing one could mint a fresh ref and,
 *     via the backend's idempotency, risk a duplicate of a still-payable order, or orphan a wallet hold.
 *     An unpaid / unreadable / absent order is left exactly as-is (a no-op).
 *   - A paid order carries no late-pay and no duplicate risk — it is done, and a fresh ref on the next
 *     checkout is a new, intended purchase. Releasing the identity changes NO backend order, hold, coupon
 *     or wallet; it only clears this browser's V2 checkout cookie.
 *   - READ + cookie-clear only. It places no order and prices nothing — the summary and place routes
 *     remain the sole money authorities.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const uid = String(session.user.id);
  const id = readIdentity(uid);
  if (!id || !id.orderId) {
    return NextResponse.json({ ok: true, data: { cleared: false } }, { headers: NO_STORE });
  }

  const order = await getOrderDetail(session.token, uid, id.orderId);
  // Clear ONLY a confirmed-paid order's identity (see SAFETY above). Anything else is a no-op.
  if (order?.paid === true) {
    clearIdentity();
    return NextResponse.json({ ok: true, data: { cleared: true } }, { headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, data: { cleared: false } }, { headers: NO_STORE });
}
