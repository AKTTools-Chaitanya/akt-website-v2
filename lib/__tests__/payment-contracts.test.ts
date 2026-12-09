import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Payment-identity contracts ported from the New App payment suite, asserting against V2's EXISTING
 * `resolveIdentity` / `basketKey` logic (no new logic added). These add the explicit, named assertions
 * the New App makes that V2's `checkout-identity.test.ts` (F5 AKT-WRESUME) covers only in bundled form.
 *
 * Source-of-truth mapping (New App → V2), assertions preserved:
 *  - amountParity.test.tsx "refuses the sheet when the gateway holds the OLD amount" / AKT-CFRECOVER
 *    "retires the stale order and opens the sheet on the FRESH session"
 *      → V2 structural equivalent: `serverGrandTotal` is part of `basketKey`, so a price-only change
 *        re-keys and `resolveIdentity` MINTS A NEW ref — the stale-amount session can never be reused.
 *  - walletResume.test.tsx "records the COMMITTED CASHFREE PAYABLE, not the cart total" /
 *    "committed amount survives wallet balance dropping to zero" (AKT-WRESUME H2)
 *      → V2: `resolveIdentity` takes NO live-balance input; a same-basket reuse returns the STORED
 *        `walletAmount`/`orderAmount` verbatim, so the committed payable is independent of live balance.
 *  - changedBasket.test.tsx (M-matrix) / outstandingOrder.test.tsx "same basket + ACTIVE → Continue;
 *    terminal → fresh order"
 *      → V2 collapses the 8-state prior-status matrix onto one `terminal` boolean: non-terminal +
 *        same basket REUSES (Continue payment); terminal MINTS (never resumes a dead order).
 *
 * The remaining New App payment-identity assertions are already A-covered by `checkout-identity.test.ts`
 * F5 (wallet reuse despite toggle, mint on changed qty/address/shipping/coupon/price, mint on terminal,
 * mint on different user). The in-flight second-sheet guard is covered at logic level by
 * `payment-flow.test.ts` (`makeDropGuard` concurrency latch); its sheet-level behaviour is a component
 * concern (Phase B/C), not a pure-logic port.
 */

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
vi.mock('../config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false } }));

import { resolveIdentity, writeIdentity } from '../checkout-identity';
import type { BasketKeyInput } from '../checkout-identity';

const BK: BasketKeyInput = {
  lines: [{ pid: 11, qty: 2 }, { pid: 7, qty: 1 }],
  addressId: '59301',
  shippingId: 'standard:Delhivery',
  useWallet: true,
  couponId: '6637',
  serverGrandTotal: 900,
};
const UID = '227263';

beforeEach(() => { jar.clear(); });

describe('amount parity (ported from amountParity.test.tsx) — a stale gateway amount is never reused', () => {
  it('a PRICE-ONLY change (same lines/address/shipping/coupon) mints a NEW ref, retiring the stale order', () => {
    // Seed an order whose server payable was ₹900.
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', orderAmount: 900 }, UID);
    // The server now reprices the identical basket to ₹950 — only the amount changed.
    const r = resolveIdentity({ ...BK, serverGrandTotal: 950 }, UID);
    expect(r.sameBasket).toBe(false);          // the ₹900 order/session is NOT reused
    expect(r.identity.orderId).toBeUndefined(); // a fresh ref is minted → a fresh session carries ₹950
    expect(r.identity.ref).not.toBe('');
  });

  it('an UNCHANGED amount keeps the same order (no needless re-mint)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', orderAmount: 900 }, UID);
    const r = resolveIdentity({ ...BK }, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1');
  });
});

describe('wallet resume H2 (ported from walletResume.test.tsx) — committed payable is backend-stored, not re-derived', () => {
  it('a same-basket reuse returns the STORED committed payable (survives a live wallet-balance drop)', () => {
    // The order committed a ₹400 wallet allocation against a ₹1200 server payable.
    writeIdentity(
      { ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, walletAmount: 400, orderAmount: 1200 },
      UID,
    );
    // Even if the live wallet balance has since dropped to zero, resolveIdentity takes no live balance:
    // it returns the committed allocation verbatim. The toggle reading OFF must not invalidate it.
    const r = resolveIdentity({ ...BK, useWallet: false }, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.walletAmount).toBe(400);  // committed allocation, not re-derived from live balance
    expect(r.identity.orderAmount).toBe(1200);  // backend-authoritative payable preserved
  });
});

describe('changed-basket termination matrix (ported from changedBasket/outstandingOrder) — adapted to V2 terminal flag', () => {
  it('NON-terminal prior + same basket → REUSES the order (Continue payment)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', terminal: false }, UID);
    const r = resolveIdentity(BK, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1');
  });

  it('TERMINAL prior (TERMINATED/EXPIRED/paid-wins all set `terminal`) → MINTS a fresh order, never resumes a dead one', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', terminal: true }, UID);
    const r = resolveIdentity(BK, UID);
    expect(r.sameBasket).toBe(false);
    expect(r.identity.orderId).toBeUndefined();
  });

  it('a changed basket after a terminal verdict still mints a new reference (no stale reuse)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', terminal: true }, UID);
    const r = resolveIdentity({ ...BK, lines: [{ pid: 11, qty: 5 }] }, UID);
    expect(r.sameBasket).toBe(false);
    expect(r.identity.orderId).toBeUndefined();
  });
});
