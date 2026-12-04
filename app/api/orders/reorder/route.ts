import { NextResponse } from 'next/server';
import { reorder, OrdersUnavailableError } from '@/lib/orders-api';
import { validatedSession } from '@/lib/session';

/**
 * POST /api/orders/reorder { order_id } → Buy again. DESTRUCTIVE: api-reorder clears the cart then
 * refills it from this order. The UI confirms (names the consequence) before calling this.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  const body = await req.json().catch(() => ({}));
  const orderId = String(body?.order_id ?? '').trim();
  if (!orderId) return NextResponse.json({ ok: false, code: 'bad_request', message: 'Missing order id.' }, { status: 400, headers: NO_STORE });
  try {
    const r = await reorder(session.token, orderId);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'reorder_failed', message: r.message || 'Could not rebuild this order.' }, { status: 422, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof OrdersUnavailableError ? 'orders_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Reorder is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
