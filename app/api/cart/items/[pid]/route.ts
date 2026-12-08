import { NextResponse } from 'next/server';
import { sharedCart, CartUnavailableError, CartRejectedError } from '@/lib/shared-cart';
import { getOrCreateDeviceId } from '@/lib/device';
import { sessionToken } from '@/lib/session';
import { parse, updateCartBody } from '@/lib/validate';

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

function parsePid(raw: string): number | null {
  const pid = Number(raw);
  return Number.isInteger(pid) && pid >= 1 ? pid : null;
}

/** PATCH /api/cart/items/[pid] { qty } → set an absolute quantity (0 removes). The adapter converts
 *  this to the shared API's add/minus delta (api-update-cart-item). */
export async function PATCH(req: Request, { params }: { params: { pid: string } }) {
  const pid = parsePid(params.pid);
  if (pid === null) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Invalid product.' }, { status: 422, headers: NO_STORE });

  const v = parse(updateCartBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;

  const deviceId = getOrCreateDeviceId();
  const token = sessionToken(); // forwarded RAW → account cart when valid, else guest device cart
  try {
    const data = await sharedCart.set(deviceId, pid, v.value.qty, token);
    return NextResponse.json({ ok: true, data, logged_in: Boolean(token) }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}

/** DELETE /api/cart/items/[pid] → remove the line (api-remove-cart-item). */
export async function DELETE(_req: Request, { params }: { params: { pid: string } }) {
  const pid = parsePid(params.pid);
  if (pid === null) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Invalid product.' }, { status: 422, headers: NO_STORE });

  const deviceId = getOrCreateDeviceId();
  const token = sessionToken(); // forwarded RAW → account cart when valid, else guest device cart
  try {
    const data = await sharedCart.remove(deviceId, pid, token);
    return NextResponse.json({ ok: true, data, logged_in: Boolean(token) }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}
