import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { addWishlist, WishlistUnavailableError } from '@/lib/wishlist-api';
import { parse, wishlistAddBody } from '@/lib/validate';

/**
 * POST /api/wishlist/items { product_id } → add to wishlist (api-add-wishlist). Token-bound. The server
 * enforces the item cap and refuses duplicates; its message is returned VERBATIM so the client can
 * surface it and roll back the optimistic insert. A refusal is 409 (not a 5xx) — it's an expected answer.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to save items.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(wishlistAddBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;

  const deviceId = getOrCreateDeviceId();
  try {
    const r = await addWishlist(session.token, deviceId, parsed.value.product_id);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'wishlist_add_failed', message: r.message || 'This item could not be saved.' }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ ok: true, message: r.message }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WishlistUnavailableError) return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wishlist/items POST]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: 'This item could not be saved right now.' }, { status: 502, headers: NO_STORE });
  }
}
