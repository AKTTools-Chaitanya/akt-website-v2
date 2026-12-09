import { describe, it, expect } from 'vitest';
import { basketSignature } from '@/lib/shared-cart';

// Phase A: the basket change-detection signature. These tests ground the route-level `cart_changed`
// guards (app/api/checkout/{summary,place}) — which were previously vacuous in production because the
// real cart_hash was hard-coded to '' and only the mocked test hashes ever differed. The signature is
// change-detection ONLY; it never asserts price/eligibility (money stays server-authoritative).

const line = (pid: number, qty: number) => ({ pid, qty });

describe('basketSignature', () => {
  it('is deterministic for the same basket', () => {
    const a = basketSignature([line(11, 2), line(12, 1)], [], null);
    const b = basketSignature([line(11, 2), line(12, 1)], [], null);
    expect(a).toBe(b);
  });

  it('is order-independent (lines sorted before hashing)', () => {
    const a = basketSignature([line(11, 2), line(12, 1)], [], null);
    const b = basketSignature([line(12, 1), line(11, 2)], [], null);
    expect(a).toBe(b);
  });

  it('changes when a quantity changes', () => {
    const before = basketSignature([line(11, 2)], [], null);
    const after = basketSignature([line(11, 5)], [], null);
    expect(after).not.toBe(before);
  });

  it('changes when a line is added or removed', () => {
    const one = basketSignature([line(11, 2)], [], null);
    const two = basketSignature([line(11, 2), line(12, 1)], [], null);
    expect(two).not.toBe(one);
  });

  it('changes when the applied coupon changes, and ignores coupon case/whitespace', () => {
    const none = basketSignature([line(11, 2)], [], null);
    const save10 = basketSignature([line(11, 2)], [], 'SAVE10');
    const save20 = basketSignature([line(11, 2)], [], 'SAVE20');
    expect(save10).not.toBe(none);
    expect(save20).not.toBe(save10);
    expect(basketSignature([line(11, 2)], [], ' save10 ')).toBe(save10);
  });

  it('counts out-of-stock lines (an OOS line makes the basket differ from one without it)', () => {
    const withoutOos = basketSignature([line(11, 2)], [], null);
    const withOos = basketSignature([line(11, 2)], [line(99, 1)], null);
    expect(withOos).not.toBe(withoutOos);
  });

  it('gives the empty basket a stable, non-empty value distinct from any non-empty basket', () => {
    const empty = basketSignature([], [], null);
    expect(empty).toBe(basketSignature([], [], null)); // stable
    expect(empty).not.toBe(''); // non-empty, so "no hash" and "empty cart" never collide
    expect(empty).not.toBe(basketSignature([line(11, 1)], [], null));
  });

  it('stays within the 128-char contract for a large basket', () => {
    const many = Array.from({ length: 200 }, (_, i) => line(1000 + i, (i % 9) + 1));
    expect(basketSignature(many, [], 'BIGCOUPONCODE').length).toBeLessThanOrEqual(128);
  });
});
