import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AKT-SELRESTORE — /api/checkout/outstanding (INTEGRATION, real signed cookie jar).
 *
 * The web Checkout calls this ONCE on entry so a return from the Cashfree redirect re-presents the
 * SAME basket (delivery address + courier) the outstanding order was placed with, instead of reverting
 * to the default address + default courier. That reversion is what breaks same-basket matching in
 * /api/checkout/summary (the basketKey includes address + courier) and drops the committed wallet.
 * These tests drive the REAL route against a real identity cookie and assert exactly what it exposes,
 * and — crucially — that a TERMINAL order is NOT re-presented as resumable.
 */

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

import { GET } from '@/app/api/checkout/outstanding/route';
import { resolveIdentity, writeIdentity, markIdentityTerminal, type BasketKeyInput } from '@/lib/checkout-identity';

const UID = '227263';
const INPUT: BasketKeyInput = {
  lines: [{ pid: 11, qty: 2 }, { pid: 7, qty: 1 }],
  addressId: '59301', shippingId: 'standard:Delhivery', useWallet: true, couponId: '6637', serverGrandTotal: 900,
};

/** Place an order under a minted ref, recording the raw selection — mirrors /api/checkout/place. */
function seedOutstanding(orderId = 'O1', extras?: { gstCompany?: string; gstNumber?: string; agentId?: string; billingAddressId?: string }): void {
  const { identity } = resolveIdentity(INPUT, UID);
  writeIdentity({ ...identity, orderId, wallet: INPUT.useWallet, walletAmount: 400, addressId: INPUT.addressId, shippingId: INPUT.shippingId, ...extras }, UID);
}
const call = async () => (await GET()).json();

beforeEach(() => { jar.clear(); sessionRef.current = { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } }; });
afterEach(() => { vi.restoreAllMocks(); });

describe('/api/checkout/outstanding', () => {
  it('returns the raw selection of an outstanding, non-terminal order (resumable)', async () => {
    seedOutstanding('O1');
    const j = await call();
    expect(j.ok).toBe(true);
    expect(j.data).toEqual({ order_id: 'O1', resumable: true, address_id: '59301', shipping_id: 'standard:Delhivery', wallet: true, gst_company: null, gst_number: null, agent_id: null, billing_address_id: null });
  });

  it('AKT-GSTCALLER: re-exposes the GST invoice + caller the order was placed with, for the resume prefill', async () => {
    seedOutstanding('O1', { gstCompany: 'Acme Pvt Ltd', gstNumber: '07AACCA1234A1Z5', agentId: 'agent-42' });
    const j = await call();
    expect(j.ok).toBe(true);
    expect(j.data).toEqual({
      order_id: 'O1', resumable: true, address_id: '59301', shipping_id: 'standard:Delhivery', wallet: true,
      gst_company: 'Acme Pvt Ltd', gst_number: '07AACCA1234A1Z5', agent_id: 'agent-42', billing_address_id: null,
    });
  });

  it('AKT-BILLRESTORE (DEFECT B): re-exposes the separate billing address the order was placed with', async () => {
    seedOutstanding('O1', { billingAddressId: '60127' });
    const j = await call();
    expect(j.data.billing_address_id).toBe('60127');
  });

  it('returns null when there is no identity at all (nothing to restore)', async () => {
    const j = await call();
    expect(j.ok).toBe(true);
    expect(j.data).toBeNull();
  });

  it('returns null when an identity exists but no order was placed under it yet', async () => {
    const { identity } = resolveIdentity(INPUT, UID);
    writeIdentity({ ...identity, addressId: INPUT.addressId, shippingId: INPUT.shippingId }, UID); // no orderId
    expect((await call()).data).toBeNull();
  });

  it('DEFECT A: a TERMINAL order still RESTORES its selections, but is NOT resumable (order_id null)', async () => {
    seedOutstanding('O1', { agentId: 'agent-42', billingAddressId: '60127' });
    markIdentityTerminal('O1', UID);
    const j = await call();
    expect(j.ok).toBe(true);
    // Selections are restored so the customer's choices repopulate the one screen…
    expect(j.data.address_id).toBe('59301');
    expect(j.data.shipping_id).toBe('standard:Delhivery');
    expect(j.data.agent_id).toBe('agent-42');
    expect(j.data.wallet).toBe(true);
    expect(j.data.billing_address_id).toBe('60127');
    // …but the dead order is NEVER re-presented as resumable (no Continue-payment / session reuse).
    expect(j.data.resumable).toBe(false);
    expect(j.data.order_id).toBeNull();
  });

  it('is user-bound: another user’s session sees nothing', async () => {
    seedOutstanding('O1');
    sessionRef.current = { token: 'T2', user: { id: 999, email: 'x@y.com', phone: '1' } };
    expect((await call()).data).toBeNull();
  });

  it('401s when signed out', async () => {
    sessionRef.current = null;
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('a legacy identity without the raw fields yields nulls (client then uses defaults), not a crash', async () => {
    const { identity } = resolveIdentity(INPUT, UID);
    writeIdentity({ ...identity, orderId: 'O1', wallet: true }, UID); // pre-AKT-SELRESTORE shape
    const j = await call();
    expect(j.data).toEqual({ order_id: 'O1', resumable: true, address_id: null, shipping_id: null, wallet: true, gst_company: null, gst_number: null, agent_id: null, billing_address_id: null });
  });
});
