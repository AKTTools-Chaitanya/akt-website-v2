import { NextResponse } from 'next/server';
import { getOrderDetail, OrdersUnavailableError } from '@/lib/orders-api';
import { validatedSession } from '@/lib/session';

/** GET /api/orders/[id] → the token owner's order detail (api-view-order). Personalised — never cached. */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  const id = String(params.id ?? '').trim();
  if (!id) return NextResponse.json({ ok: false, code: 'bad_request', message: 'Missing order id.' }, { status: 400, headers: NO_STORE });
  try {
    const detail = await getOrderDetail(session.token, session.user.id, id);
    if (!detail) return NextResponse.json({ ok: false, code: 'not_found', message: 'We couldn’t find that order.' }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ ok: true, data: { detail } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof OrdersUnavailableError ? 'orders_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'This order is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
