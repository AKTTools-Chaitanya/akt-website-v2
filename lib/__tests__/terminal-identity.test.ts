import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * AKT-V2-P1-01 — terminal checkout-identity persistence + the same-basket retry flow (INTEGRATION).
 *
 * New-App source of truth: features/checkout/CheckoutContext.tsx `markIdentityTerminal`, and the
 * __tests__ suites terminalOffer.test.tsx / dropTerminal.test.tsx / outstandingOrder.test.tsx. The New
 * App flags `terminal` ONLY from a backend-authoritative verdict — the gateway status TERMINATED/EXPIRED
 * (gatewayTerminal/gatewayUnpayable) and the drop endpoint's own `order_terminal` re-read — never from a
 * client cancel, and never for a PAID order. Here the two web BFF routes own those verdicts; this suite
 * drives the REAL routes against a real signed cookie jar and asserts the identity transition AND that
 * the next same-basket checkout mints a FRESH client_order_ref (V2 requirement: a terminal order must
 * never be re-used — the backend answers a dead ref with no payment session → "payment not started").
 */

/* checkout-identity runs REAL against an in-memory cookie jar + a real-length secret. */
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
vi.mock('@/lib/config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false, apiBase: 'https://t', readOnly: false } }));

const sessionRef: { current: { token: string; user: { id: number; email: string; phone: string } } | null } = {
  current: { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } },
};
vi.mock('@/lib/session', () => ({ validatedSession: vi.fn(async () => sessionRef.current), sessionToken: () => 'TKN' }));

const m = { paymentStatus: vi.fn(), dropTransaction: vi.fn() };
const { CUE } = vi.hoisted(() => ({ CUE: class CUE extends Error {} }));
vi.mock('@/lib/checkout-api', () => ({
  paymentStatus: (...a: unknown[]) => m.paymentStatus(...a),
  dropTransaction: (...a: unknown[]) => m.dropTransaction(...a),
  CheckoutUnavailableError: CUE,
}));

import { GET as statusGET } from '@/app/api/payment/status/route';
import { POST as droppedPOST } from '@/app/api/checkout/dropped/route';
import {
  resolveIdentity, writeIdentity, readIdentity, markIdentityTerminal, type BasketKeyInput,
} from '@/lib/checkout-identity';

const UID = '227263';
const INPUT: BasketKeyInput = {
  lines: [{ pid: 11, qty: 2 }, { pid: 7, qty: 1 }],
  addressId: '59301', shippingId: 'standard:Delhivery', useWallet: true, couponId: '6637', serverGrandTotal: 900,
};

/** Place an order under a minted ref (mirrors what /api/checkout/place persists on submit). */
function seedOutstanding(orderId = 'O1'): string {
  const { identity } = resolveIdentity(INPUT, UID);
  writeIdentity({ ...identity, orderId, wallet: INPUT.useWallet, walletAmount: 400 }, UID);
  return identity.ref;
}
const statusReq = (orderId: string) => new NextRequest(`http://localhost/api/payment/status?order_id=${orderId}`);
const dropReq = (orderId: string, status = 'RECONCILE') =>
  new NextRequest('http://localhost/api/checkout/dropped', { method: 'POST', body: JSON.stringify({ order_id: orderId, status }), headers: { 'content-type': 'application/json' } });

beforeEach(() => { jar.clear(); sessionRef.current = { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } }; m.paymentStatus.mockReset(); m.dropTransaction.mockReset(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('markIdentityTerminal — the New-App narrowing guards (unit)', () => {
  it('flags only when an identity exists, matches the orderId, and is not already terminal', () => {
    expect(markIdentityTerminal('O1', UID)).toBe(false);          // no identity
    seedOutstanding('O1');
    expect(markIdentityTerminal('OTHER', UID)).toBe(false);        // orderId mismatch — never condemn a replacement
    expect(readIdentity(UID)?.terminal).toBeUndefined();
    expect(markIdentityTerminal('O1', UID)).toBe(true);            // match → flags
    expect(readIdentity(UID)?.terminal).toBe(true);
    expect(markIdentityTerminal('O1', UID)).toBe(false);           // idempotent — already terminal
  });
  it('FLAGS, never clears: the ref and orderId survive so backend idempotency is intact', () => {
    const ref = seedOutstanding('O1');
    markIdentityTerminal('O1', UID);
    const id = readIdentity(UID)!;
    expect(id.ref).toBe(ref); expect(id.orderId).toBe('O1'); expect(id.terminal).toBe(true);
  });
});

describe('payment-status route — gateway TERMINATED/EXPIRED flags terminal (gatewayTerminal/Unpayable)', () => {
  it('TERMINATED flags the identity, so the next same-basket checkout mints a FRESH ref', async () => {
    const original = seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'TERMINATED', raw: {} });
    const res = await statusGET(statusReq('O1'));
    expect((await res.json()).data.terminal).toBe(true);
    expect(readIdentity(UID)?.terminal).toBe(true);
    // the retry flow: resolveIdentity now mints fresh for the same basket
    const next = resolveIdentity(INPUT, UID);
    expect(next.sameBasket).toBe(false);
    expect(next.identity.ref).not.toBe(original);
    expect(next.identity.orderId).toBeUndefined();
  });
  it('EXPIRED flags it too (gatewayUnpayable), rotating the next ref', async () => {
    const original = seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'EXPIRED', raw: {} });
    await statusGET(statusReq('O1'));
    expect(readIdentity(UID)?.terminal).toBe(true);
    expect(resolveIdentity(INPUT, UID).identity.ref).not.toBe(original);
  });
  it('ACTIVE does NOT flag it — retry/resume reuses the SAME ref (New-App ACTIVE preservation)', async () => {
    const original = seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'ACTIVE', raw: {} });
    const res = await statusGET(statusReq('O1'));
    const j = await res.json();
    expect(j.data.pending).toBe(true); expect(j.data.terminal).toBe(false);
    expect(readIdentity(UID)?.terminal).toBeUndefined();
    const next = resolveIdentity(INPUT, UID);
    expect(next.sameBasket).toBe(true);
    expect(next.identity.ref).toBe(original);   // same ref → backend returns the same order (resume)
  });
  it('PAID is never flagged terminal, and the identity is preserved for PurchaseTracker to re-read', async () => {
    seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'PAID', raw: {} });
    const res = await statusGET(statusReq('O1'));
    expect((await res.json()).data.paid).toBe(true);
    const id = readIdentity(UID);
    expect(id?.terminal).toBeUndefined();
    expect(id?.orderId).toBe('O1');             // NOT cleared — a later PurchaseTracker read still owns it
  });
  it("a status read for an order that is NOT this session's is forbidden and flags nothing", async () => {
    seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'TERMINATED', raw: {} });
    const res = await statusGET(statusReq('SOMEONE_ELSE'));
    expect(res.status).toBe(403);
    expect(m.paymentStatus).not.toHaveBeenCalled();
    expect(readIdentity(UID)?.terminal).toBeUndefined();
  });
});

describe('dropped route — the drop endpoint order_terminal re-read flags terminal (dropTerminal parity)', () => {
  it('order_terminal:true flags the identity and rotates the next ref', async () => {
    const original = seedOutstanding('O1');
    m.dropTransaction.mockResolvedValue({ released: true, reason: 'released', terminal: true, terminalReason: 'dropped' });
    const res = await droppedPOST(dropReq('O1'));
    expect((await res.json()).data.terminal).toBe(true);
    expect(readIdentity(UID)?.terminal).toBe(true);
    expect(resolveIdentity(INPUT, UID).identity.ref).not.toBe(original);
  });
  it('order_terminal:false leaves the identity alone — the order stays resumable', async () => {
    const original = seedOutstanding('O1');
    m.dropTransaction.mockResolvedValue({ released: false, reason: 'webhook-busy', terminal: false, terminalReason: '' });
    await droppedPOST(dropReq('O1'));
    expect(readIdentity(UID)?.terminal).toBeUndefined();
    expect(resolveIdentity(INPUT, UID).identity.ref).toBe(original);
  });
  it('a drop for a non-session order is forbidden and flags nothing', async () => {
    seedOutstanding('O1');
    const res = await droppedPOST(dropReq('SOMEONE_ELSE'));
    expect(res.status).toBe(403);
    expect(m.dropTransaction).not.toHaveBeenCalled();
    expect(readIdentity(UID)?.terminal).toBeUndefined();
  });
});

describe('a changed basket re-keys regardless of a terminal flag (New-App parity)', () => {
  it('mints a fresh ref for a different basket even when the prior order was terminal', async () => {
    seedOutstanding('O1');
    m.paymentStatus.mockResolvedValue({ orderStatus: 'TERMINATED', raw: {} });
    await statusGET(statusReq('O1'));
    const changed = { ...INPUT, serverGrandTotal: 1200 }; // a price move = a different checkout
    const next = resolveIdentity(changed, UID);
    expect(next.sameBasket).toBe(false);
  });
});
