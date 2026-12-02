import { NextResponse } from 'next/server';
import { sharedCart, CartUnavailableError } from '@/lib/shared-cart';
import { getOrCreateDeviceId } from '@/lib/device';
import { validatedSession } from '@/lib/session';

/** Personalised — never cached or prerendered, never in a shared cache. */
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function fail(e: unknown) {
  const code = e instanceof CartUnavailableError ? 'cart_unavailable' : 'error';
  return NextResponse.json({ ok: false, code, message: 'Your cart is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
}

/**
 * GET /api/cart → the shared New-App cart.
 *
 * When a valid session cookie is present we forward the RAW token so the backend returns the
 * ACCOUNT cart (email-keyed, with the guest cart already merged at login); otherwise we read the
 * guest device cart by device_id. The session is VALIDATED here (api-get-profile): a stale cookie
 * is cleared and reported as logged-out — never silently shown as a guest "success".
 */
export async function GET() {
  const deviceId = getOrCreateDeviceId();
  const session = await validatedSession(); // null when guest or when a stale cookie was cleared
  try {
    const data = await sharedCart.get(deviceId, session?.token);
    return NextResponse.json(
      { ok: true, data, logged_in: Boolean(session), user: session?.user ?? null },
      { status: 200, headers: NO_STORE },
    );
  } catch (e) {
    return fail(e);
  }
}
