import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { removeWishlist, WishlistUnavailableError } from '@/lib/wishlist-api';

/**
 * DELETE /api/wishlist/items/[pid] → remove from wishlist (api-delete-wishlist, keyed on product_id).
 * Token-bound. "Already gone" is treated as success for an idempotent UI.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function DELETE(_req: Request, { params }: { params: { pid: string } }) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const pid = Number(params.pid);
  if (!Number.isInteger(pid) || pid <= 0) return NextResponse.json({ ok: false, code: 'bad_request', message: 'Invalid product.' }, { status: 400, headers: NO_STORE });

  const deviceId = getOrCreateDeviceId();
  try {
    const r = await removeWishlist(session.token, deviceId, pid);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'wishlist_remove_failed', message: r.message || 'This item could not be removed.' }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ ok: true, message: r.message }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WishlistUnavailableError) return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wishlist/items DELETE]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'wishlist_unavailable', message: 'This item could not be removed right now.' }, { status: 502, headers: NO_STORE });
  }
}
