import { NextResponse } from 'next/server';
import { sharedCart, CartUnavailableError, CartRejectedError } from '@/lib/shared-cart';
import { getOrCreateDeviceId } from '@/lib/device';
import { sessionToken } from '@/lib/session';
import { parse, addToCartBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

function fail(e: unknown) {
  // A business refusal (out of stock, max order, MOV…) carries the server's own wording and is NOT
  // a technical failure: surface it verbatim so the card can explain itself and stop inviting a
  // retry. 200 (like the coupon route's `coupon_rejected`) so the client always reads the body.
  if (e instanceof CartRejectedError) {
    return NextResponse.json({ ok: false, code: 'rejected', message: e.message }, { status: 200, headers: NO_STORE });
  }
  const code = e instanceof CartUnavailableError ? 'cart_unavailable' : 'error';
  return NextResponse.json({ ok: false, code, message: 'Your cart is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
}

/** POST /api/cart/items { pid, qty } → add to the shared cart (api-add-to-cart). Server enforces stock + MOQ. */
export async function POST(req: Request) {
  // Zod: only product id + quantity are accepted from the browser — never a price.
  const v = parse(addToCartBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;

  const deviceId = getOrCreateDeviceId();
  const token = sessionToken(); // forwarded RAW → account cart when valid, else guest device cart
  try {
    const data = await sharedCart.add(deviceId, v.value.pid, v.value.qty, token);
    return NextResponse.json({ ok: true, data, logged_in: Boolean(token) }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}
