import type { EligibleCoupon } from './cart-types';

/**
 * The New App's "best offer" rule (api/domain/coupon), shared by the cart RewardsTrack and the
 * checkout coupon card so the two can never name different offers.
 *
 * Prefer a coupon the basket already qualifies for (the highest-value one wins); otherwise the
 * nearest LOCKED one, so the UI can say "Add ₹X more to unlock". `basis` is the PRE-coupon goods
 * total (taxable + GST) the backend tests `min_order` against. Nothing here authorises anything —
 * the server still rules on Apply, and `shortfall` is only a display hint.
 */
export type RewardOffer = {
  code: string;
  /** rupee value of the saving; for a percent coupon, an estimate against the basis, capped at `max` */
  discount: number;
  minOrder: number;
  /** 0 when the basket already qualifies */
  shortfall: number;
  /** a percent coupon states its rate; a fixed one does not */
  percent: number | null;
};

function toOffer(c: EligibleCoupon, basis: number): RewardOffer {
  const discount = c.type === 'percent'
    ? Math.round(Math.min(c.max ?? Infinity, (Math.max(basis, c.min_order) * c.value) / 100))
    : c.value;
  return { code: c.code, discount, minOrder: c.min_order, shortfall: Math.max(0, c.min_order - basis), percent: c.type === 'percent' ? c.value : null };
}

export function pickBestOffer(list: EligibleCoupon[], basis: number): RewardOffer | null {
  // The coupons list now carries already-used coupons (for the sheet's "Used" tab); never name one of
  // those as the track's offer — the server refuses it, one use per customer for good.
  const open = list.filter((c) => !c.already_used);
  if (!open.length) return null;
  const scored = open.map((c) => toOffer(c, basis));
  const qualifying = scored.filter((o) => o.shortfall <= 0).sort((a, b) => b.discount - a.discount);
  return qualifying[0] ?? scored.slice().sort((a, b) => a.shortfall - b.shortfall)[0] ?? null;
}

/** The headline label for an offer: "20% off" for a percent coupon, "Save ₹100" for a fixed one. */
export function offerSave(o: RewardOffer): string {
  return o.percent != null ? `${o.percent}% off` : `Save ₹${o.discount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}
