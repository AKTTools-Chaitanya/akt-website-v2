import { describe, expect, it } from 'vitest';
import { packOf, stepUp, stepDown, type CartItem } from '../cart';

/**
 * Pack arithmetic for the cart stepper (AKT Part-2 fix). The shared backend coerces a delta of exactly
 * 1 up to `min_order` and floor-deletes a line that drops below it, so the cart MUST step by the pack
 * size (`jump`), never by a bare 1. These lock that contract.
 */
const line = (over: Partial<CartItem>): CartItem => ({
  id: '1', name: 'x', price: 1, image: '', slug: 'x', qty: 1, ...over,
});

describe('packOf', () => {
  it('normal product (no pack fields) → min 1, jump 1, no max', () => {
    expect(packOf(line({}))).toEqual({ min: 1, jump: 1, max: null });
  });
  it('pack of 30 (jump = min) → min 30, jump 30', () => {
    expect(packOf(line({ minOrder: 30, jumpValue: 30, maxOrder: 300 }))).toEqual({ min: 30, jump: 30, max: 300 });
  });
  it('min set but jump missing → jump falls back to min (never 1)', () => {
    expect(packOf(line({ minOrder: 12 }))).toEqual({ min: 12, jump: 12, max: null });
  });
  it('explicit jump smaller than min is respected (e.g. min 30, step 6)', () => {
    expect(packOf(line({ minOrder: 30, jumpValue: 6 }))).toEqual({ min: 30, jump: 6, max: null });
  });
  it('maxOrder 0 is treated as no cap', () => {
    expect(packOf(line({ maxOrder: 0 })).max).toBeNull();
  });
});

describe('stepUp', () => {
  it('normal product steps by 1', () => {
    expect(stepUp(line({ qty: 3 }))).toBe(4);
  });
  it('pack steps by the pack size', () => {
    expect(stepUp(line({ qty: 30, minOrder: 30, jumpValue: 30 }))).toBe(60);
  });
  it('caps at max_order (never overshoots)', () => {
    expect(stepUp(line({ qty: 90, minOrder: 30, jumpValue: 30, maxOrder: 100 }))).toBe(100);
  });
  it('already at cap → returns current qty (caller does nothing)', () => {
    expect(stepUp(line({ qty: 100, minOrder: 30, jumpValue: 30, maxOrder: 100 }))).toBe(100);
  });
});

describe('stepDown', () => {
  it('normal product steps down by 1', () => {
    expect(stepDown(line({ qty: 3 }))).toBe(2);
  });
  it('pack above the floor steps down by the pack size', () => {
    expect(stepDown(line({ qty: 60, minOrder: 30, jumpValue: 30 }))).toBe(30);
  });
  it('pack AT the floor → 0 (remove the line, not a silent partial)', () => {
    // the exact video bug: one "−" on a single pack must deliberately remove, not leave a broken qty
    expect(stepDown(line({ qty: 30, minOrder: 30, jumpValue: 30 }))).toBe(0);
  });
  it('normal product at qty 1 → 0 (remove)', () => {
    expect(stepDown(line({ qty: 1 }))).toBe(0);
  });
});
