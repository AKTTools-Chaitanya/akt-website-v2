import { NextResponse } from 'next/server';
import { buyAgainHistory, OrdersUnavailableError } from '@/lib/orders-api';
import { getProductsByIds } from '@/lib/api';
import { buyAgainMeta } from '@/lib/buy-again';
import { validatedSession } from '@/lib/session';

/**
 * GET /api/buy-again[?page=&limit=] → the signed-in customer's "Order again" products (paid history,
 * newest first): api-app-buy-again gives the ids + history meta (owner derived from the token), then
 * the catalogue gives their LIVE prices/stock. `meta` maps product id → "4 orders · Mar 2026" for the
 * cards. Powers the home "Order again" rail and the View-all page (which pages via ?page). Personalised
 * — never cached.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  const url = new URL(req.url);
  const pageParam = Number(url.searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : undefined;
  try {
    const history = await buyAgainHistory(session.token, session.user.id, page ? { page } : undefined);
    const products = history.length ? await getProductsByIds(history.map((h) => h.id)) : [];
    // id → "4 orders · Mar 2026" (omitted where the backend sent no history, so no entry is "no line").
    const meta: Record<string, string> = {};
    for (const h of history) {
      const line = buyAgainMeta(h.buys, h.lastBought);
      if (line) meta[String(h.id)] = line;
    }
    return NextResponse.json({ ok: true, data: { products, meta, total: history.length } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof OrdersUnavailableError ? 'orders_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Order again is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
