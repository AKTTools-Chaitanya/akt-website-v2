import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { viewCheckout, applyCoupon, removeCoupon, CheckoutUnavailableError } from '@/lib/checkout-api';
import { sharedCart } from '@/lib/shared-cart';
import { parse, applyCouponBody } from '@/lib/validate';

/**
 * Apply / remove a coupon on the shared backend (api-apply-coupon / api-remove-coupon).
 * Coupon reservations and consumption are 100% backend-owned (CPNHOLD/CPNPAY/CPNGUARD, live in
 * production). This route never mints, consumes or releases a reservation.
 *
 * MONEY-SAFETY: apply posts `total_value = couponBasis` (round(cart_taxable + cart_gst), the
 * PRE-coupon basket — AKT-CPNBASIS), read fresh from the server, NOT the discounted grand total and
 * NEVER a browser-supplied amount. Remove targets the actual `used_coupon_id` (the reservation row),
 * which is never silently discarded.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to apply a coupon.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(applyCouponBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;

  const deviceId = getOrCreateDeviceId();
  try {
    const totals = await viewCheckout(session.token, deviceId);
    const r = await applyCoupon(session.token, String(session.user.id), parsed.value.code, totals.couponBasis);
    if (!r.ok) {
      // A business rejection (expired / below minimum / already used) — show the server's reason.
      return NextResponse.json({ ok: false, code: 'coupon_rejected', message: r.message || 'This coupon could not be applied.' }, { headers: NO_STORE });
    }
    // Return the fresh cart so the caller reflects the discount WITHOUT a page reload. Every other
    // cart-mutation route returns `data` (the client does applyServer(r.data)); apply/remove did not,
    // so the reservation landed on the backend but the cart UI stayed stale until init() re-ran.
    // The apply already succeeded — if the read-back hiccups, still report success (the client keeps
    // its state and a later refresh reconciles); never turn a landed reservation into a false failure.
    const data = await sharedCart.get(deviceId, session.token).catch(() => undefined);
    return NextResponse.json({ ok: true, data, message: r.message || 'Coupon applied.' }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'coupon_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[cart/coupon POST]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'coupon_unavailable', message: 'Coupons are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const deviceId = getOrCreateDeviceId();
  try {
    // Prefer an explicit used_coupon_id from the client; otherwise read the applied one off the cart.
    const body = (await req.json().catch(() => ({}))) as { used_coupon_id?: unknown };
    let usedCouponId = typeof body.used_coupon_id === 'string' || typeof body.used_coupon_id === 'number' ? String(body.used_coupon_id) : '';
    if (!usedCouponId) {
      const totals = await viewCheckout(session.token, deviceId);
      usedCouponId = totals.coupon?.id ?? totals.droppedCoupon?.id ?? '';
    }
    if (!usedCouponId) {
      const data = await sharedCart.get(deviceId, session.token).catch(() => undefined);
      return NextResponse.json({ ok: true, data, message: 'No coupon applied.' }, { headers: NO_STORE });
    }
    const r = await removeCoupon(session.token, String(session.user.id), usedCouponId);
    // Mirror apply: hand back the fresh cart so the UI drops the discount without a reload.
    const data = r.ok ? await sharedCart.get(deviceId, session.token).catch(() => undefined) : undefined;
    return NextResponse.json({ ok: r.ok, data, message: r.message || 'Coupon removed.' }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'coupon_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[cart/coupon DELETE]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'coupon_unavailable', message: 'Coupons are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
