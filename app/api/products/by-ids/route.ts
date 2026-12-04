import { NextResponse } from 'next/server';
import { getProductsByIds } from '@/lib/api';

/**
 * POST /api/products/by-ids { ids: number[] } → current catalogue rows for those ids (live price /
 * stock), in order. Used by the Recently Viewed rail: the device stores only ids, this turns them
 * into prices, so a remembered price is never shown stale. Public read; short cache.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body?.ids) ? body.ids.map((n: unknown) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, 20) : [];
  if (!ids.length) return NextResponse.json({ ok: true, data: { products: [] } });
  try {
    const products = await getProductsByIds(ids);
    return NextResponse.json({ ok: true, data: { products } }, { headers: { 'Cache-Control': 'private, max-age=30' } });
  } catch {
    return NextResponse.json({ ok: true, data: { products: [] } });
  }
}
