import { describe, it, expect } from 'vitest';
import { pickBestOffer, offerSave, shouldShowRewardsTrack } from '@/lib/coupon-offer';
import type { EligibleCoupon } from '@/lib/cart-types';

const fixed = (code: string, value: number, min: number): EligibleCoupon => ({ code, type: 'fixed', value, max: null, min_order: min });
const percent = (code: string, value: number, min: number, max: number | null): EligibleCoupon => ({ code, type: 'percent', value, max, min_order: min });

describe('pickBestOffer', () => {
  it('returns null for an empty list', () => {
    expect(pickBestOffer([], 1000)).toBeNull();
  });

  it('prefers the highest-value coupon the basket already qualifies for', () => {
    const o = pickBestOffer([fixed('A', 100, 500), fixed('B', 250, 800)], 1000);
    expect(o?.code).toBe('B');
    expect(o?.shortfall).toBe(0);
  });

  it('when nothing qualifies, names the NEAREST locked one with its shortfall', () => {
    const o = pickBestOffer([fixed('FAR', 500, 5000), fixed('NEAR', 100, 1200)], 1000);
    expect(o?.code).toBe('NEAR');
    expect(o?.shortfall).toBe(200);
  });

  it('estimates a rupee discount for a percent coupon, capped at max', () => {
    // 10% of 2000 = 200, capped at 150
    const o = pickBestOffer([percent('P', 10, 0, 150)], 2000);
    expect(o?.discount).toBe(150);
    expect(o?.percent).toBe(10);
  });

  it('labels fixed vs percent offers for the headline', () => {
    expect(offerSave(pickBestOffer([fixed('A', 100, 0)], 1000)!)).toBe('Save ₹100');
    expect(offerSave(pickBestOffer([percent('P', 15, 0, null)], 1000)!)).toBe('15% off');
  });
});

describe('shouldShowRewardsTrack — MOV progress for everyone, coupons only when signed in', () => {
  const base = { hasSummary: true, signedIn: false, movBelow: false, hasOffer: false, hasApplied: false };

  it('shows for a GUEST below the minimum (mirrors the sticky "Add ₹X more" bar)', () => {
    expect(shouldShowRewardsTrack({ ...base, signedIn: false, movBelow: true })).toBe(true);
  });

  it('shows for a signed-in customer below the minimum', () => {
    expect(shouldShowRewardsTrack({ ...base, signedIn: true, movBelow: true })).toBe(true);
  });

  it('shows a coupon offer / applied coupon only when signed in', () => {
    expect(shouldShowRewardsTrack({ ...base, signedIn: true, hasOffer: true })).toBe(true);
    expect(shouldShowRewardsTrack({ ...base, signedIn: true, hasApplied: true })).toBe(true);
    // a guest with (somehow) an offer but who clears the minimum sees nothing — they cannot apply it
    expect(shouldShowRewardsTrack({ ...base, signedIn: false, hasOffer: true })).toBe(false);
  });

  it('hides when the minimum is met and there is no coupon to name', () => {
    expect(shouldShowRewardsTrack({ ...base, signedIn: true, movBelow: false })).toBe(false);
  });

  it('never shows without a loaded summary', () => {
    expect(shouldShowRewardsTrack({ ...base, hasSummary: false, movBelow: true })).toBe(false);
  });
});
