import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { listCoupons, isCouponExpired, todayYmd } from '@/lib/checkout-api';
import type { EligibleCoupon } from '@/lib/cart-types';

/**
 * Eligible-coupons list — api-coupon-codes (GET, auth). The endpoint returns the whole table,
 * expired rows included, so expiry is filtered here against the server's OWN rule
 * (`validity_till <= today`, <=, so TODAY is already expired). Backend coupons are fixed-amount
 * discounts (akt_coupen_tbl has no percent column), so `type` is always 'fixed'. Eligibility
 * against the cart minimum stays the backend's decision at apply time; this only lists.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  // Not signed in → an empty list (the coupon box is sign-in-gated and must degrade, not error).
  if (!session) return NextResponse.json({ ok: true, data: { coupons: [] } }, { headers: NO_STORE });

  try {
    const today = todayYmd();
    const rows = await listCoupons(session.token);
    const coupons: EligibleCoupon[] = rows
      .filter((c) => !isCouponExpired(c.validTill, today) && !c.alreadyUsed)
      .map((c) => ({ code: c.code, type: 'fixed', value: c.discount, max: null, min_order: c.minOrder }));
    return NextResponse.json({ ok: true, data: { coupons } }, { headers: NO_STORE });
  } catch (err) {
    console.error('[coupons]', err instanceof Error ? err.message : err);
    // A listing failure is not fatal to checkout — show nothing rather than break the page.
    return NextResponse.json({ ok: true, data: { coupons: [] } }, { headers: NO_STORE });
  }
}
