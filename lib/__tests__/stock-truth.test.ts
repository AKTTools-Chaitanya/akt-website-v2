import { describe, it, expect } from 'vitest';
import { isOutOfStockRefusal, refusalIsFresh, STOCK_REFUSAL_TTL_MS } from '../stock-truth';

describe('isOutOfStockRefusal — matches the backend wordings, nothing else', () => {
  it('matches the two known stock refusals (case-insensitive)', () => {
    expect(isOutOfStockRefusal('This product is currently out of stock.')).toBe(true);
    expect(isOutOfStockRefusal('OUT OF STOCK')).toBe(true);
    expect(isOutOfStockRefusal('The available quantity for Screwdriver is: 3')).toBe(true);
  });

  it('does NOT match other refusals (MOV, coupon, auth) — fading an in-stock product costs a sale', () => {
    expect(isOutOfStockRefusal('Minimum order value is ₹699')).toBe(false);
    expect(isOutOfStockRefusal('This coupon is not valid')).toBe(false);
    expect(isOutOfStockRefusal('Your cart is temporarily unavailable.')).toBe(false);
    expect(isOutOfStockRefusal('')).toBe(false);
    expect(isOutOfStockRefusal(null)).toBe(false);
    expect(isOutOfStockRefusal(undefined)).toBe(false);
  });
});

describe('refusalIsFresh — a mark outlives the index only until the next rebuild', () => {
  it('is fresh right after the mark and stale past the TTL', () => {
    const now = 1_000_000_000_000;
    expect(refusalIsFresh(now, now)).toBe(true);
    expect(refusalIsFresh(now, now + STOCK_REFUSAL_TTL_MS - 1)).toBe(true);
    expect(refusalIsFresh(now, now + STOCK_REFUSAL_TTL_MS)).toBe(false);
    expect(refusalIsFresh(now, now + STOCK_REFUSAL_TTL_MS + 1)).toBe(false);
  });

  it('an unset mark is never fresh', () => {
    expect(refusalIsFresh(undefined)).toBe(false);
  });
});
