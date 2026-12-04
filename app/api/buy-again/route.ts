import { NextResponse } from 'next/server';
import { buyAgainIds, OrdersUnavailableError } from '@/lib/orders-api';
import { getProductsByIds } from '@/lib/api';
import { validatedSession } from '@/lib/session';

/**
 * GET /api/buy-again → the signed-in customer's "Order again" products (paid history, newest first):
 * api-app-buy-again gives the ids (owner derived from the token), then the catalogue gives their LIVE
 * prices/stock. Powers the home "Order again" rail and the View-all page. Personalised — never cached.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  try {
    const ids = await buyAgainIds(session.token, session.user.id);
    const products = ids.length ? await getProductsByIds(ids) : [];
    return NextResponse.json({ ok: true, data: { products, total: ids.length } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof OrdersUnavailableError ? 'orders_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Order again is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
