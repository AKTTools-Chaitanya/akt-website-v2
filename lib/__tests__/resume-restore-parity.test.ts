// Resume/restore PARITY — maps the New App's canonical resume/restore invariants onto the website's
// ACTUAL model. The New App resumes via an Outcome-A/Outcome-B reorder flow (restoreCart / restoreStock
// / unifiedContinue); V2 instead preserves the in-flight basket, order, wallet HOLD and coupon
// reservation through the backend idempotency ref (`resolveIdentity` + `basketKey`, AKT-APPIDEM). So the
// website equivalent of "restore the cart / preserve the reservation / decide resume-vs-fresh" is:
// the SAME basket resolves to the SAME order+ref (reservation rides with it), and ANY relevant change
// mints a fresh ref. These tests assert those invariants against real V2 code. (restoreStock's pure
// planner is ported+tested separately in restore-plan.test.ts.)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
vi.mock('../config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false } }));

import { basketKey, resolveIdentity, writeIdentity } from '../checkout-identity';

// A representative in-flight basket: two lines, an address, a courier, wallet on, coupon applied.
const BK = {
  lines: [{ pid: 11, qty: 2 }, { pid: 7, qty: 1 }],
  addressId: '59301', shippingId: 'standard:Delhivery', useWallet: true, couponId: 'SAVE200', serverGrandTotal: 3050,
};
const UID = '227263';
// Seed an outstanding order under the current basket (as a placed-but-unpaid order would leave it).
const seedOrder = (over: Record<string, unknown> = {}) =>
  writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, walletAmount: 200, ...over }, UID);

beforeEach(() => jar.clear());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

// ── Coupon reservation preservation (New App U9 / restoreCart A9-A10) ────────────────────────────
// New App invariant: a reservation held for an in-flight order survives resume untouched; the client
// applies/removes NOTHING. V2 equivalent: the coupon id is part of the basket key, so the same basket
// WITH the same coupon reuses the same order (and thus the same backend reservation), and resolve
// performs no apply/remove of its own.
describe('coupon reservation preservation (U9 / A9-A10 equivalent)', () => {
  it('same basket + same coupon → reuses the SAME order (reservation preserved, nothing re-applied)', () => {
    seedOrder();
    const r = resolveIdentity(BK, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1'); // same order ⇒ same backend coupon reservation rides with it
  });

  it('swapping the coupon (SAVE200 → FLAT100) mints a FRESH ref — old reservation is released by the backend', () => {
    seedOrder();
    const r = resolveIdentity({ ...BK, couponId: 'FLAT100' }, UID);
    expect(r.sameBasket).toBe(false);
    expect(r.identity.orderId).toBeUndefined();
  });

  it('removing the coupon (→ null) also mints fresh', () => {
    seedOrder();
    expect(resolveIdentity({ ...BK, couponId: null }, UID).sameBasket).toBe(false);
  });

  it('the coupon identity is encoded in the basket key (a coupon change is a different key)', () => {
    expect(basketKey(BK)).not.toBe(basketKey({ ...BK, couponId: 'FLAT100' }));
    expect(basketKey(BK)).not.toBe(basketKey({ ...BK, couponId: null }));
    // resolve is a pure decision: no apply/remove side effect — resolving twice is stable.
    seedOrder();
    expect(resolveIdentity(BK, UID).identity.orderId).toBe(resolveIdentity(BK, UID).identity.orderId);
  });
});

// ── restoreCart: the restored cart must multiset-match the order (New App restoredMatchesOrder) ───
// V2 equivalent: the basket key IS the exact cart (sorted lines), so a stale order can never be
// resumed against a changed cart — any line add/remove/qty change mints fresh.
describe('cart fidelity (restoreCart multiset-match equivalent)', () => {
  it('reordering the same lines is the same basket (multiset identity)', () => {
    expect(basketKey(BK)).toBe(basketKey({ ...BK, lines: [{ pid: 7, qty: 1 }, { pid: 11, qty: 2 }] }));
  });

  it('adding a line mints fresh (the cart changed)', () => {
    seedOrder();
    const r = resolveIdentity({ ...BK, lines: [...BK.lines, { pid: 99, qty: 1 }] }, UID);
    expect(r.sameBasket).toBe(false);
  });

  it('removing a line mints fresh', () => {
    seedOrder();
    expect(resolveIdentity({ ...BK, lines: [{ pid: 11, qty: 2 }] }, UID).sameBasket).toBe(false);
  });

  it('changing a quantity mints fresh', () => {
    seedOrder();
    expect(resolveIdentity({ ...BK, lines: [{ pid: 11, qty: 3 }, { pid: 7, qty: 1 }] }, UID).sameBasket).toBe(false);
  });
});

// ── unifiedContinue: the unified resume-vs-fresh decision (New App U1/U2 + terminal/in-flight guards)
// V2 equivalent: resolveIdentity is the single entry that decides reuse (Outcome-A: reuse the order
// via its ref) vs mint-fresh, and never resumes a terminal or wrong-user order.
describe('unifiedContinue decision (U1/U2 + guards equivalent)', () => {
  it('U1 — a reusable in-flight order (same basket, non-terminal, same user) is RESUMED', () => {
    seedOrder();
    const r = resolveIdentity(BK, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1');
  });

  it('U2 — a terminal order is never resumed; a fresh ref is minted', () => {
    seedOrder({ terminal: true });
    expect(resolveIdentity(BK, UID).sameBasket).toBe(false);
  });

  it('a different user never resumes another user\'s order (identity is user-bound)', () => {
    seedOrder();
    expect(resolveIdentity(BK, 'otheruser').sameBasket).toBe(false);
  });

  it('no outstanding order → always a fresh ref (nothing to resume)', () => {
    const r = resolveIdentity(BK, UID);
    expect(r.sameBasket).toBe(false);
    expect(r.identity.ref.startsWith('web1-')).toBe(true);
  });
});
