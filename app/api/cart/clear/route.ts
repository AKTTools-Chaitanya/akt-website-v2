import { NextResponse } from 'next/server';
import { sharedCart, CartUnavailableError } from '@/lib/shared-cart';
import { getOrCreateDeviceId } from '@/lib/device';
import { sessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/** POST /api/cart/clear → empty the shared device cart (api-clear-cart-items). */
export async function POST() {
  const deviceId = getOrCreateDeviceId();
  const token = sessionToken(); // forwarded RAW → clears the account cart when valid, else guest
  try {
    const data = await sharedCart.clear(deviceId, token);
    return NextResponse.json({ ok: true, data, logged_in: Boolean(token) }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof CartUnavailableError ? 'cart_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Your cart is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
