import { NextResponse } from 'next/server';
import { listOrders, OrdersUnavailableError } from '@/lib/orders-api';
import { validatedSession } from '@/lib/session';

/** The signed-in customer's order history (api-my-orders). Personalised — never cached. */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET /api/orders[?page=] → the token owner's orders, newest first. */
export async function GET(req: Request) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  const page = Math.max(1, Number(new URL(req.url).searchParams.get('page')) || 1);
  try {
    const orders = await listOrders(session.token, session.user.id, page);
    return NextResponse.json({ ok: true, data: { orders } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof OrdersUnavailableError ? 'orders_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Your orders are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
