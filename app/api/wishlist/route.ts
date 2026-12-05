import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { getWishlist, WishlistUnavailableError } from '@/lib/wishlist-api';

/**
 * GET /api/wishlist → the token owner's saved products (api-get-wishlist). Returns full product rows
 * (for the cards) plus the id list (for app-wide heart membership). Personalised — never cached.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });
  const deviceId = getOrCreateDeviceId();
  try {
    const products = await getWishlist(session.token, String(session.user.id), deviceId);
    return NextResponse.json({ ok: true, data: { products, ids: products.map((p) => Number(p.pro_id)) } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WishlistUnavailableError) return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wishlist]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: 'Your wishlist is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
