import { describe, expect, it } from 'vitest';
import { formatINR, priceView, inStock } from '../price';
import type { Product } from '../types';

/**
 * Money-display safety. The non-finite guard is ported from the New App's money.ts "values that are not
 * numbers" rule (`src/lib/__tests__/money.test.ts`): never render NaN/Infinity into a price. V2 shows
 * **whole rupees** by design (Intl `maximumFractionDigits: 0`), so the New App paise assertions do NOT
 * transfer; the Indian grouping and the non-finite guard do. This test also pins `formatINR` and
 * `priceView`, which had no V2 coverage before.
 *
 * FIX (this change): `formatINR` previously rendered "₹NaN" / "₹∞" for non-finite input — a V2-only
 * defect. Now guarded to ₹0.
 */
describe('formatINR — money display', () => {
  it('uses Indian digit grouping (lakh/crore), not thousands', () => {
    expect(formatINR(100000)).toBe('₹1,00,000'); // one lakh, NOT ₹100,000
    expect(formatINR(1234567)).toBe('₹12,34,567');
    expect(formatINR(10000000)).toBe('₹1,00,00,000'); // one crore
  });

  it('rounds to whole rupees (V2 display choice; no paise)', () => {
    expect(formatINR(1234.5)).toBe('₹1,235');
    expect(formatINR(1234.4)).toBe('₹1,234');
    expect(formatINR(996)).toBe('₹996');
    expect(formatINR(0)).toBe('₹0');
  });

  it('never renders NaN or Infinity into a price (money-safety)', () => {
    expect(formatINR(Number.NaN)).toBe('₹0');
    expect(formatINR(Number.POSITIVE_INFINITY)).toBe('₹0');
    expect(formatINR(Number.NEGATIVE_INFINITY)).toBe('₹0');
  });

  it('keeps the sign on a negative amount (refund/adjustment)', () => {
    expect(formatINR(-99)).toBe('-₹99');
  });
});

describe('priceView — storefront sale-price rule', () => {
  const p = (over: Partial<Product>): Product => ({ pro_actual_price: '0', pro_discounted_price: '0', qty: '0', ...(over as object) } as Product);

  it('sells at the discounted price when it is a real discount below MRP', () => {
    expect(priceView(p({ pro_actual_price: '1000', pro_discounted_price: '800' }))).toEqual({
      mrp: 1000,
      price: 800,
      onSale: true,
      discountPct: 20,
    });
  });

  it('falls back to MRP when there is no discount', () => {
    expect(priceView(p({ pro_actual_price: '1000', pro_discounted_price: '0' }))).toEqual({
      mrp: 1000,
      price: 1000,
      onSale: false,
      discountPct: 0,
    });
  });

  it('is not "on sale" when the discounted price is not below MRP', () => {
    const v = priceView(p({ pro_actual_price: '1000', pro_discounted_price: '1000' }));
    expect(v.onSale).toBe(false);
    expect(v.price).toBe(1000);
  });

  it('uses the discounted price when MRP is absent', () => {
    const v = priceView(p({ pro_actual_price: '0', pro_discounted_price: '500' }));
    expect(v.price).toBe(500);
    expect(v.onSale).toBe(false);
  });

  // Values as api-product-detail sent them for JCID P15 on 26 Dec 2026: the MRP sits in pro_discounted_price.
  it('shows the running Bumper Deal price, which is what the cart charges', () => {
    expect(priceView(p({ pro_actual_price: '45000', pro_discounted_price: 45000, campaign_price: 17998.200000000001 })))
      .toEqual({ mrp: 45000, price: 17998.2, onSale: true, discountPct: 60 });
  });
  it('uses the deal price when the regular selling price is still sent too', () => {
    expect(priceView(p({ pro_actual_price: '45000', pro_discounted_price: '19998', campaign_price: 17998.2 })).price).toBe(17998.2);
  });
  it.each([undefined, null, 0, '', 'abc'])('ignores an empty deal price (%s)', (campaign_price) => {
    expect(priceView(p({ pro_actual_price: '45000', pro_discounted_price: '19998', campaign_price }))).toMatchObject({ price: 19998, onSale: true });
  });
});

describe('inStock', () => {
  it.each([
    [0, 1, false], [1, 1, true], [1, 2, false], [2, 2, true], [29, 30, false], [30, 30, true],
    ['1', '2', false], ['2', '2', true], [5, undefined, true], [5, 0, true], [5, null, true], [-3, 1, false], [undefined, 1, false],
  ])('quantity %s with minimum order %s → %s', (qty, min_order, expected) => {
    expect(inStock({ qty, min_order })).toBe(expected);
  });
});
