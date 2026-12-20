// AKT-RESTOREPLAN — website port of the New App's restoreStock planning + restoreCart safety
// classifiers. Cases ported from the New App source of truth
// (src/features/orders/__tests__/restoreStock.test.tsx `planRestoration` block, and the
// classification table in restoreCart.test.tsx). The invariant that matters most: an order whose
// every line is out of stock must predict `planned: []` so the caller never posts to api-reorder
// (which would DELETE the cart and put nothing back).
import { describe, expect, it } from 'vitest';
import {
  planRestoration, restorationNotice, nothingRestorableMessage,
  isUnconfirmedRestore, isCartUntouchedRefusal,
} from '../restore-plan';

const line = (productId: number, name: string, qty: number) => ({ productId, name, qty });
const stock = (entries: [number, number][]) => new Map<number, number>(entries);

describe('planRestoration (mirrors backend reconciliation: drop zero-stock, clamp short)', () => {
  it('everything in stock → complete, every line planned, nothing dropped or reduced', () => {
    const plan = planRestoration(
      [line(11, 'Multimeter', 2), line(7, 'Tweezer set', 1)],
      stock([[11, 5], [7, 3]]),
    );
    expect(plan.complete).toBe(true);
    expect(plan.planned).toEqual([{ productId: 11, qty: 2 }, { productId: 7, qty: 1 }]);
    expect(plan.dropped).toEqual([]);
    expect(plan.reduced).toEqual([]);
    expect(restorationNotice(plan)).toBeNull();
  });

  it('a zero-stock line is DROPPED; the rest still plans; not complete', () => {
    const plan = planRestoration(
      [line(11, 'Multimeter', 2), line(7, 'Tweezer set', 1)],
      stock([[11, 5], [7, 0]]),
    );
    expect(plan.planned).toEqual([{ productId: 11, qty: 2 }]);
    expect(plan.dropped).toEqual([{ productId: 7, name: 'Tweezer set', want: 1 }]);
    expect(plan.complete).toBe(false);
  });

  it('a short line is CLAMPED down to available and recorded in reduced', () => {
    const plan = planRestoration([line(7, 'Tweezer set', 4)], stock([[7, 2]]));
    expect(plan.planned).toEqual([{ productId: 7, qty: 2 }]);
    expect(plan.reduced).toEqual([{ productId: 7, name: 'Tweezer set', want: 4, got: 2 }]);
    expect(plan.complete).toBe(false);
  });

  it('a product missing from the catalogue counts as zero (deleted/hidden) → dropped', () => {
    const plan = planRestoration([line(999, 'Ghost product', 1)], stock([[11, 5]]));
    expect(plan.planned).toEqual([]);
    expect(plan.dropped).toEqual([{ productId: 999, name: 'Ghost product', want: 1 }]);
  });

  it('nothing available → planned is empty, all dropped — the case that must never post', () => {
    const plan = planRestoration(
      [line(1, 'A', 1), line(2, 'B', 2), line(3, 'C', 1)],
      stock([[1, 0], [2, 0], [3, 0]]),
    );
    expect(plan.planned).toEqual([]);
    expect(plan.dropped).toHaveLength(3);
    expect(plan.complete).toBe(false);
  });

  it('truncates fractional / clamps negative quantities before comparing', () => {
    const plan = planRestoration([line(7, 'Tweezer set', 2.9)], stock([[7, 10]]));
    expect(plan.planned).toEqual([{ productId: 7, qty: 2 }]); // want truncates to 2
  });
});

describe('restorationNotice (names one, counts many; states the reduced numbers)', () => {
  it('names a single out-of-stock product', () => {
    const plan = planRestoration([line(1, 'Hot air station', 1), line(2, 'Multimeter', 1)], stock([[1, 0], [2, 5]]));
    expect(restorationNotice(plan)).toContain('Hot air station');
    expect(restorationNotice(plan)).toMatch(/out of stock/i);
  });

  it('counts (does not name) when several are out of stock', () => {
    const plan = planRestoration([line(1, 'A', 1), line(2, 'B', 1), line(3, 'C', 1)], stock([[1, 0], [2, 0], [3, 5]]));
    const n = restorationNotice(plan)!;
    expect(n).toContain('2 products');
    expect(n).not.toContain('A'); // individual names are not listed when counting
  });

  it('states both numbers for a reduced line', () => {
    const plan = planRestoration([line(7, 'Tweezer set', 4)], stock([[7, 2]]));
    expect(restorationNotice(plan)).toBe('Only 2 of 4 Tweezer set are available, so your cart has 2.');
  });
});

describe('nothingRestorableMessage (cart clause only when there is a cart to protect)', () => {
  it('adds the cart-protection clause when the cart holds something', () => {
    expect(nothingRestorableMessage(true)).toMatch(/your cart has not been changed/i);
  });
  it('omits the cart-protection clause when the cart is empty', () => {
    // the head still says "add to your cart"; only the "has not been changed" clause is conditional
    expect(nothingRestorableMessage(false)).not.toMatch(/has not been changed/i);
    expect(nothingRestorableMessage(false)).toMatch(/out of stock/i);
  });
});

describe('isUnconfirmedRestore — UNKNOWN iff no HTTP response arrived (TIMEOUT/NETWORK only)', () => {
  it('true for exactly TIMEOUT and NETWORK', () => {
    expect(isUnconfirmedRestore({ code: 'TIMEOUT' })).toBe(true);
    expect(isUnconfirmedRestore({ code: 'NETWORK' })).toBe(true);
  });
  it('false for every determinate backend code', () => {
    for (const code of ['BACKEND', 'NOT_FOUND', 'VALIDATION', 'SERVER', 'INVALID_RESPONSE', 'UNAUTHENTICATED', 'RATE_LIMITED']) {
      expect(isUnconfirmedRestore({ code })).toBe(false);
    }
  });
  it('false for a non-error / absent code', () => {
    expect(isUnconfirmedRestore(undefined)).toBe(false);
    expect(isUnconfirmedRestore(null)).toBe(false);
    expect(isUnconfirmedRestore({})).toBe(false);
  });
});

describe('isCartUntouchedRefusal — keyed on serverCode, never message text', () => {
  it('true only for the cart-untouched refusal codes', () => {
    expect(isCartUntouchedRefusal({ serverCode: 'REORDER_IN_PROGRESS' })).toBe(true);
    expect(isCartUntouchedRefusal({ serverCode: 'CART_SCOPE_INVALID' })).toBe(true);
  });
  it('false for an ordinary backend refusal and for an unknown future code', () => {
    expect(isCartUntouchedRefusal({ serverCode: 'BACKEND' })).toBe(false);
    expect(isCartUntouchedRefusal({ serverCode: 'SOME_FUTURE_CODE' })).toBe(false);
    expect(isCartUntouchedRefusal(undefined)).toBe(false);
    expect(isCartUntouchedRefusal({})).toBe(false);
  });
});
