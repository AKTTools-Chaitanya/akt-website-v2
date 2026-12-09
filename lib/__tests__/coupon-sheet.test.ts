import { describe, it, expect } from 'vitest';
import { pickBestOffer } from '@/lib/coupon-offer';
import { formatValidTill } from '@/components/cart/CouponSheet';
import type { EligibleCoupon } from '@/lib/cart-types';

// Phase B — the coupon list now carries already-used coupons (for the sheet's "Used" tab). The
// RewardsTrack / checkout offer must never name one, because the server refuses a spent coupon.
const coupon = (code: string, value: number, min: number, used = false): EligibleCoupon => ({
  code, type: 'fixed', value, max: null, min_order: min, already_used: used,
});

describe('pickBestOffer ignores already-used coupons', () => {
  it('never names a used coupon even when it is the highest value and eligible', () => {
    const list = [coupon('USED200', 200, 0, true), coupon('SAVE50', 50, 0, false)];
    expect(pickBestOffer(list, 1000)?.code).toBe('SAVE50');
  });

  it('returns null when every coupon is already used', () => {
    expect(pickBestOffer([coupon('A', 100, 0, true), coupon('B', 50, 0, true)], 1000)).toBeNull();
  });

  it('still picks the nearest locked coupon among the open ones', () => {
    const list = [coupon('USED', 999, 0, true), coupon('NEAR', 100, 1200, false), coupon('FAR', 300, 5000, false)];
    expect(pickBestOffer(list, 1000)?.code).toBe('NEAR'); // smallest shortfall among open coupons
  });
});

describe('formatValidTill', () => {
  it('formats a well-formed Y-m-d', () => {
    expect(formatValidTill('2026-10-31')).toBe('31 Oct 2026');
  });
  it('returns null for blank or malformed input', () => {
    expect(formatValidTill('')).toBeNull();
    expect(formatValidTill('2026/10/31')).toBeNull();
    expect(formatValidTill('2026-13-40')).toBeNull();
    expect(formatValidTill(null)).toBeNull();
  });
});
