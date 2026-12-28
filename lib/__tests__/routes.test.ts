import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/* ----- checkout-identity runs REAL against an in-memory cookie jar + a real-length secret ----- */
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
vi.mock('@/lib/config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false, apiBase: 'https://t', readOnly: false } }));

/* ----- data dependencies are mocked; the routes' own logic (identity, gating, mapping) is real ----- */
const sessionRef: { current: { token: string; user: { id: number; email: string; phone: string } } | null } = {
  current: { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } },
};
vi.mock('@/lib/session', () => ({ validatedSession: vi.fn(async () => sessionRef.current), sessionToken: () => 'TKN' }));
vi.mock('@/lib/device', () => ({ getOrCreateDeviceId: () => 'w_dev', peekDeviceId: () => 'w_dev' }));

const m = {
  cartGet: vi.fn(),
  viewCheckout: vi.fn(),
  courierCharges: vi.fn(),
  submitCheckout: vi.fn(),
  listAddresses: vi.fn(),
  applyCoupon: vi.fn(),
  removeCoupon: vi.fn(),
  paymentStatus: vi.fn(),
  dropTransaction: vi.fn(),
  logoutApi: vi.fn(),
};
// Hoisted so the (hoisted) vi.mock factory below can reference it at setup time.
const { CUE } = vi.hoisted(() => ({ CUE: class CUE extends Error {} }));
vi.mock('@/lib/shared-cart', () => ({ sharedCart: { get: (...a: unknown[]) => m.cartGet(...a) }, CartUnavailableError: class extends Error {} }));
vi.mock('@/lib/addresses-api', () => ({ listAddresses: (...a: unknown[]) => m.listAddresses(...a) }));
vi.mock('@/lib/auth', () => ({ getAuthToken: () => 'TKN', clearAuthToken: () => {}, setAuthToken: () => {} }));
vi.mock('@/lib/auth-api', () => ({ logout: (...a: unknown[]) => m.logoutApi(...a) }));
vi.mock('@/lib/checkout-api', () => ({
  viewCheckout: (...a: unknown[]) => m.viewCheckout(...a),
  courierCharges: (...a: unknown[]) => m.courierCharges(...a),
  submitCheckout: (...a: unknown[]) => m.submitCheckout(...a),
  dropTransaction: (...a: unknown[]) => m.dropTransaction(...a),
  applyCoupon: (...a: unknown[]) => m.applyCoupon(...a),
  removeCoupon: (...a: unknown[]) => m.removeCoupon(...a),
  paymentStatus: (...a: unknown[]) => m.paymentStatus(...a),
  shippingRateParam: (o: { charge: number; courier: string }) => `${o.charge}-${o.courier}`,
  toPaise: (r: number) => Math.round(r * 100),
  CheckoutUnavailableError: CUE,
}));

import { POST as placePOST } from '@/app/api/checkout/place/route';
import { GET as statusGET } from '@/app/api/payment/status/route';
import { GET as summaryGET } from '@/app/api/checkout/summary/route';
import { GET as cartGET } from '@/app/api/cart/route';
import { POST as couponPOST, DELETE as couponDELETE } from '@/app/api/cart/coupon/route';
import { POST as logoutPOST } from '@/app/api/auth/logout/route';
import { readIdentity } from '@/lib/checkout-identity';
import { config } from '@/lib/config';

const UID = '227263';
const postReq = (url: string, body: unknown) => new NextRequest(`http://localhost${url}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const delReq = (url: string, body?: unknown) => new NextRequest(`http://localhost${url}`, { method: 'DELETE', ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
const getReq = (url: string) => new NextRequest(`http://localhost${url}`);

function defaults() {
  m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 2, in_stock: true }], unavailable: [], cart_hash: 'H1' });
  m.viewCheckout.mockResolvedValue({ grandTotal: 900, weightKg: 1, walletBalance: 200, couponBasis: 900, coupon: null, couponDropped: null, droppedCoupon: null, minimumOrder: null, unavailable: [] });
  m.courierCharges.mockResolvedValue([{ id: 'standard:Delhivery', courier: 'Delhivery', charge: 99, kind: 'standard', eta: '' }]);
  m.listAddresses.mockResolvedValue([{ id: 5, pincode: '110001', address1: 'x' }]);
  m.submitCheckout.mockResolvedValue({ orderId: 'ORD1', paymentSessionId: 'sess', cfOrderId: 'cf', orderAmount: 400, alreadyPaid: false, recovery: null, message: '' });
  m.dropTransaction.mockResolvedValue({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
}

beforeEach(() => { jar.clear(); vi.clearAllMocks(); sessionRef.current = { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } }; defaults(); config.authCookieSecret = 'x'.repeat(32); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const base = { address_id: '5', shipping_method: 'standard:Delhivery', use_wallet: false };

describe('POST /api/checkout/place', () => {
  it('same basket submitted twice reuses the SAME client_order_ref', async () => {
    await placePOST(postReq('/api/checkout/place', base));
    await placePOST(postReq('/api/checkout/place', base));
    const ref0 = m.submitCheckout.mock.calls[0][1].clientOrderRef;
    const ref1 = m.submitCheckout.mock.calls[1][1].clientOrderRef;
    expect(ref0).toBe(ref1);
  });

  it('a changed basket produces a DIFFERENT reference', async () => {
    await placePOST(postReq('/api/checkout/place', base));
    m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 5, in_stock: true }], unavailable: [], cart_hash: 'H1' }); // qty changed
    await placePOST(postReq('/api/checkout/place', base));
    expect(m.submitCheckout.mock.calls[0][1].clientOrderRef).not.toBe(m.submitCheckout.mock.calls[1][1].clientOrderRef);
  });

  it('D2/AKT-BASKETTERM: a changed basket RETIRES the outgoing non-terminal order before minting a new one', async () => {
    // First place creates ORD1 and stores it in the identity.
    await placePOST(postReq('/api/checkout/place', base));
    expect(readIdentity(UID)?.orderId).toBe('ORD1');
    expect(m.dropTransaction).not.toHaveBeenCalled(); // same-basket path never retires
    // Basket changes (qty) → a fresh ref is minted → the outgoing ORD1 must be reconciled FIRST.
    m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 5, in_stock: true }], unavailable: [], cart_hash: 'H1' });
    m.submitCheckout.mockResolvedValue({ orderId: 'ORD2', paymentSessionId: 'sess2', cfOrderId: 'cf2', orderAmount: 400, alreadyPaid: false, recovery: null, message: '' });
    await placePOST(postReq('/api/checkout/place', base));
    expect(m.dropTransaction).toHaveBeenCalledTimes(1);
    expect(m.dropTransaction.mock.calls[0][1]).toBe('ORD1');   // the OUTGOING order
    expect(m.dropTransaction.mock.calls[0][2]).toBe('RECONCILE'); // asserts nothing — backend-gated release
  });

  it('D2/AKT-BASKETTERM: a same-basket retry NEVER retires (the backend collapses it by idempotency)', async () => {
    await placePOST(postReq('/api/checkout/place', base));
    await placePOST(postReq('/api/checkout/place', base)); // identical basket → same ref
    expect(m.dropTransaction).not.toHaveBeenCalled();
  });

  it('D2/AKT-BASKETTERM: retiring the outgoing order never blocks the new order (drop is best-effort)', async () => {
    await placePOST(postReq('/api/checkout/place', base));
    m.dropTransaction.mockResolvedValue({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
    m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 5, in_stock: true }], unavailable: [], cart_hash: 'H1' });
    m.submitCheckout.mockResolvedValue({ orderId: 'ORD2', paymentSessionId: 'sess2', cfOrderId: 'cf2', orderAmount: 400, alreadyPaid: false, recovery: null, message: '' });
    const res = await placePOST(postReq('/api/checkout/place', base));
    const j = await res.json();
    expect(j.ok).toBe(true);
    expect(j.data.order_id).toBe('ORD2'); // the new order was placed despite an unreachable reconcile
  });

  it('reconcile-required → 409 reconcile_required, NO second order, identity not written', async () => {
    m.submitCheckout.mockResolvedValue({ orderId: '5', paymentSessionId: null, cfOrderId: null, orderAmount: null, alreadyPaid: false, recovery: 'reconcile-required', message: 'review' });
    const res = await placePOST(postReq('/api/checkout/place', base));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('reconcile_required');
    expect(m.submitCheckout).toHaveBeenCalledTimes(1); // no auto-retry
    expect(readIdentity(UID)?.orderId).toBeUndefined();
  });

  it('cart_hash mismatch → 409 cart_changed, no submit', async () => {
    const res = await placePOST(postReq('/api/checkout/place', { ...base, cart_hash: 'OLD' }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('cart_changed');
    expect(m.submitCheckout).not.toHaveBeenCalled();
  });

  it('already-paid → clears identity, returns PAID with the server amount', async () => {
    m.submitCheckout.mockResolvedValue({ orderId: '9', paymentSessionId: null, cfOrderId: null, orderAmount: 611, alreadyPaid: true, recovery: null, message: '' });
    const res = await placePOST(postReq('/api/checkout/place', base));
    const j = await res.json();
    expect(j.data.status).toBe('PAID');
    expect(j.data.payable.amount_paise).toBe(61100);
    expect(readIdentity(UID)).toBeNull(); // cleared
  });

  it('below MOV → 409, no order submitted', async () => {
    m.viewCheckout.mockResolvedValue({ grandTotal: 500, weightKg: 1, walletBalance: 0, couponBasis: 500, coupon: null, minimumOrder: { value: 699, met: false, shortfall: 199 } });
    const res = await placePOST(postReq('/api/checkout/place', base));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('below_mov');
    expect(m.submitCheckout).not.toHaveBeenCalled();
  });

  it('wallet selection → payment_type wallet; stored allocation uses the backend order_amount (F4)', async () => {
    // grand = 900 + 99 = 999; backend order_amount = 400 → committed wallet = 599
    const res = await placePOST(postReq('/api/checkout/place', { ...base, use_wallet: true }));
    expect(m.submitCheckout.mock.calls[0][1].useWallet).toBe(true);
    const j = await res.json();
    expect(j.data.payable.amount_paise).toBe(40000); // authoritative order_amount, not the client estimate
    const stored = readIdentity(UID)!;
    expect(stored.orderAmount).toBe(400);
    expect(stored.walletAmount).toBe(599); // grand - order_amount, the ACTUAL allocation
  });

  it('F4: missing backend amount → display uses the server estimate, but the AUTHORITATIVE field is NOT fabricated', async () => {
    m.submitCheckout.mockResolvedValue({ orderId: 'ORD1', paymentSessionId: 'sess', cfOrderId: 'cf', orderAmount: null, alreadyPaid: false, recovery: null, message: '' });
    const res = await placePOST(postReq('/api/checkout/place', base)); // wallet off → display payable = grand = 999
    expect((await res.json()).data.payable.amount_paise).toBe(99900);   // display estimate
    const stored = readIdentity(UID)!;
    expect(stored.orderAmount).toBeUndefined(); // authoritative amount stays UNAVAILABLE — no fabricated number
  });

  it('F4: valid backend amount is stored as the authoritative amount (not an estimate)', async () => {
    const res = await placePOST(postReq('/api/checkout/place', { ...base, use_wallet: true })); // order_amount=400, grand=999
    expect(readIdentity(UID)!.orderAmount).toBe(400);
    expect((await res.json()).data.payable.amount_paise).toBe(40000);
  });

  it('F4: backend order_amount GREATER than the website grand → RAW value stays authoritative, only DISPLAY clamps', async () => {
    // grand = 900 + 99 = 999; the backend reports a higher charge (1200)
    m.submitCheckout.mockResolvedValue({ orderId: 'ORD1', paymentSessionId: 'sess', cfOrderId: 'cf', orderAmount: 1200, alreadyPaid: false, recovery: null, message: '' });
    const res = await placePOST(postReq('/api/checkout/place', base));
    expect(readIdentity(UID)!.orderAmount).toBe(1200);                  // RAW backend amount — NOT clamped to grand
    expect((await res.json()).data.payable.amount_paise).toBe(99900);  // display payable clamped to grand (999), separate field
  });

  it('F1: production + misconfigured secret → 503 config_error, NO backend submit, NO order', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    config.authCookieSecret = ''; // missing in production
    const res = await placePOST(postReq('/api/checkout/place', base));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('checkout_config_error');
    expect(m.submitCheckout).not.toHaveBeenCalled(); // failed closed BEFORE any submit
  });

  it('F1: production + valid secret → proceeds and submits normally', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    config.authCookieSecret = 'x'.repeat(32);
    const res = await placePOST(postReq('/api/checkout/place', base));
    expect(res.status).toBe(200);
    expect(m.submitCheckout).toHaveBeenCalledTimes(1);
  });

  it('session id is returned to the browser but NOT persisted in the identity (F2)', async () => {
    await placePOST(postReq('/api/checkout/place', base));
    const payload = Buffer.from(jar.get('akt_checkout_identity')!.split('.')[0], 'base64url').toString('utf8');
    expect(payload).not.toMatch(/sess/); // the payment_session_id is not in the cookie
  });

describe('AKT-COURIERGONE: the chosen courier is not in the fresh list', () => {
    const D = { id: 'standard:Delhivery', courier: 'Delhivery', charge: 99, kind: 'standard', eta: '' };
    const B = { id: 'standard:Borzo Shipping Service', courier: 'Borzo Shipping Service', charge: 160, kind: 'standard', eta: '' };
    const F = { id: 'fast:Blue Dart', courier: 'Blue Dart', charge: 300, kind: 'fast', eta: '' };
    const order = (id: string, extra = {}) => placePOST(postReq('/api/checkout/place', { ...base, shipping_method: id, ...extra }));
    const nothingHappened = () => { expect(m.submitCheckout).not.toHaveBeenCalled(); expect(m.dropTransaction).not.toHaveBeenCalled(); };

    it('present: the order goes out with that courier and its price', async () => {
      m.courierCharges.mockResolvedValue([D, B]);
      expect((await order(B.id)).status).toBe(200);
      expect(m.submitCheckout.mock.calls[0][1].shippingRate).toBe('160-Borzo Shipping Service');
    });
    it.each([
      ['Borzo', B.id, [D, F], 'Borzo Shipping Service is not available right now. Please choose another delivery option.'],
      ['another courier', D.id, [B], 'Delhivery is not available right now. Please choose another delivery option.'],
      ['a fast courier', F.id, [D], 'Blue Dart is not available right now. Please choose another delivery option.'],
    ])('missing (%s): 409, no order, no wallet hold, no identity', async (_, id, list, message) => {
      m.courierCharges.mockResolvedValue(list);
      const res = await order(id, { use_wallet: true });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ ok: false, code: 'courier_unavailable', message });
      nothingHappened();
      expect(jar.size).toBe(0);
    });
    it('all missing: still no_delivery, no order (as before)', async () => {
      m.courierCharges.mockResolvedValue([]);
      const res = await order(B.id);
      expect([res.status, (await res.json()).code]).toEqual([409, 'no_delivery']);
      nothingHappened();
    });
    it('the courier check itself fails: still 502, no order (as before)', async () => {
      m.courierCharges.mockRejectedValue(new CUE('down'));
      const res = await order(B.id);
      expect([res.status, (await res.json()).code]).toEqual([502, 'checkout_unavailable']);
      nothingHappened();
    });
    it('resume of an unpaid order: same ref, same order and session; other couriers coming and going do not matter', async () => {
      m.courierCharges.mockResolvedValue([D, B]);
      const first = await (await order(B.id)).json();
      m.courierCharges.mockResolvedValue([F, B]);
      const again = await (await order(B.id)).json();
      expect(again).toEqual(first);
      expect(m.submitCheckout.mock.calls[1][1].clientOrderRef).toBe(m.submitCheckout.mock.calls[0][1].clientOrderRef);
      expect(m.dropTransaction).not.toHaveBeenCalled();
    });
    it('unpaid order whose courier is gone: that order is left alone, and resumes when the courier is back', async () => {
      m.courierCharges.mockResolvedValue([D, B]);
      await order(B.id, { use_wallet: true });
      const cookie = new Map(jar);
      m.courierCharges.mockResolvedValue([D]);
      expect((await order(B.id, { use_wallet: true })).status).toBe(409);
      expect(m.submitCheckout).toHaveBeenCalledTimes(1);
      expect(m.dropTransaction).not.toHaveBeenCalled();
      expect(jar).toEqual(cookie);
      m.courierCharges.mockResolvedValue([D, B]);
      expect((await order(B.id, { use_wallet: true })).status).toBe(200);
      expect(m.submitCheckout.mock.calls[1][1].clientOrderRef).toBe(m.submitCheckout.mock.calls[0][1].clientOrderRef);
      expect(m.dropTransaction).not.toHaveBeenCalled();
    });
  });

    it('401 when not signed in', async () => {
    sessionRef.current = null;
    expect((await placePOST(postReq('/api/checkout/place', base))).status).toBe(401);
  });
});

describe('GET /api/payment/status', () => {
  async function placeThenStatusUrl(): Promise<string> {
    await placePOST(postReq('/api/checkout/place', base)); // writes identity with orderId ORD1
    return '/api/payment/status?order_id=ORD1';
  }

  it('matching identity → backend queried; PAID → paid true', async () => {
    const url = await placeThenStatusUrl();
    m.paymentStatus.mockResolvedValue({ orderStatus: 'PAID', raw: {} });
    const j = await (await statusGET(getReq(url))).json();
    expect(m.paymentStatus).toHaveBeenCalledWith('ORD1');
    expect(j.data.paid).toBe(true);
  });

  it('missing identity → 403', async () => {
    expect((await statusGET(getReq('/api/payment/status?order_id=ORD1'))).status).toBe(403);
    expect(m.paymentStatus).not.toHaveBeenCalled();
  });

  it('mismatched order id → 403, backend never queried (no arbitrary lookup)', async () => {
    await placeThenStatusUrl();
    const res = await statusGET(getReq('/api/payment/status?order_id=SOMEONE_ELSE'));
    expect(res.status).toBe(403);
    expect(m.paymentStatus).not.toHaveBeenCalled();
  });

  it('tampered identity → 403', async () => {
    await placeThenStatusUrl();
    const [, mac] = jar.get('akt_checkout_identity')!.split('.');
    const forged = Buffer.from(JSON.stringify({ key: 'k', ref: 'r12345678', orderId: 'ORD1', uid: UID, exp: Date.now() + 1e6 }), 'utf8').toString('base64url');
    jar.set('akt_checkout_identity', `${forged}.${mac}`);
    expect((await statusGET(getReq('/api/payment/status?order_id=ORD1'))).status).toBe(403);
  });

  it('not signed in → 401', async () => {
    sessionRef.current = null;
    expect((await statusGET(getReq('/api/payment/status?order_id=ORD1'))).status).toBe(401);
  });

  it('unreadable backend status → 502, never falsely "failed"', async () => {
    const url = await placeThenStatusUrl();
    m.paymentStatus.mockRejectedValue(new CUE('down'));
    const res = await statusGET(getReq(url));
    expect(res.status).toBe(502);
    const j = await res.json();
    expect(j.ok).toBe(false);
    expect(JSON.stringify(j)).not.toMatch(/fail/i); // not classified as a payment failure
  });
});

describe('GET /api/checkout/summary', () => {
  it('restores the committed allocation for an outstanding same-basket wallet order, independent of the toggle', async () => {
    // Seed an outstanding wallet order via place (wallet on)
    await placePOST(postReq('/api/checkout/place', { ...base, use_wallet: true }));
    // Reopen summary with the toggle OFF — F5/AKT-WRESUME must still restore the allocation
    const res = await summaryGET(getReq('/api/checkout/summary?address_id=5&use_wallet=0'));
    const s = (await res.json()).data;
    expect(s.wallet.applied_paise).toBe(59900); // the stored 599 allocation, not min(balance, grand)
    expect(s.wallet.enabled).toBe(true);
  });

  it('AKT-H2UI: an outstanding same-basket order surfaces held_paise + outstanding (the wallet hold)', async () => {
    await placePOST(postReq('/api/checkout/place', { ...base, use_wallet: true })); // committed = 599
    const s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5&use_wallet=0'))).json()).data;
    // The money is HELD against the in-progress order — surfaced distinctly so the UI never shows a
    // bare, misleading "₹0 available".
    expect(s.wallet.outstanding).toBe(true);
    expect(s.wallet.held_paise).toBe(59900);
    expect(s.wallet.held_paise).toBe(s.wallet.applied_paise); // held == what is applied to that order
  });

  it('AKT-H2UI: with no outstanding order the wallet is not held (held_paise 0, outstanding false)', async () => {
    const s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5&use_wallet=1'))).json()).data;
    expect(s.wallet.outstanding).toBe(false);
    expect(s.wallet.held_paise).toBe(0);
    // a live (not held) wallet selection still applies normally against the balance
    expect(s.wallet.applied_paise).toBe(20000); // min(walletBalance 200, grand)
  });

  it('empty cart / missing address / out-of-stock / below-MOV each gate readiness', async () => {
    m.cartGet.mockResolvedValue({ items: [], unavailable: [], cart_hash: 'H1' });
    let s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5'))).json()).data;
    expect(s.ready).toBe(false);
    expect(s.reasons).toContain('cart_empty');

    defaults();
    s = (await (await summaryGET(getReq('/api/checkout/summary'))).json()).data; // no address_id
    expect(s.reasons).toContain('no_address');

    m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 1, in_stock: false }], unavailable: [{ pid: 11, qty: 1, reason: 'oos' }], cart_hash: 'H1' });
    s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5'))).json()).data;
    expect(s.reasons).toContain('out_of_stock');

    defaults();
    m.viewCheckout.mockResolvedValue({ grandTotal: 500, weightKg: 1, walletBalance: 0, couponBasis: 500, coupon: null, minimumOrder: { value: 699, met: false, shortfall: 199 } });
    s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5'))).json()).data;
    expect(s.reasons).toContain('below_mov');
  });

  it('AKT-RESVVIEW: view-checkout reservation block gates readiness even when get-cart says in stock', async () => {
    // The exact bug: get-cart judges PHYSICAL qty (item reads in stock), but view-checkout judges
    // AVAILABILITY (last unit held by another order) and returns it in out_of_stock_items. Without
    // surfacing that, Pay stayed enabled and the customer was only refused at Place Order.
    m.cartGet.mockResolvedValue({ items: [{ pid: 11, qty: 1, in_stock: true }], unavailable: [], cart_hash: 'H1' });
    m.viewCheckout.mockResolvedValue({
      grandTotal: 900, weightKg: 1, walletBalance: 0, couponBasis: 900, coupon: null, couponDropped: null,
      droppedCoupon: null, minimumOrder: null,
      unavailable: [{ pid: 11, qty: 1, name: 'MECHANIC ROBOT Microscope', image: 'a.jpg', reason: 'Product is now out of stock' }],
    });
    const s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5'))).json()).data;
    expect(s.ready).toBe(false);
    expect(s.reasons).toContain('out_of_stock');
    expect(s.unavailable).toHaveLength(1);
    expect(s.unavailable[0]).toMatchObject({ pid: 11, name: 'MECHANIC ROBOT Microscope', reason: 'Product is now out of stock' });
  });

  it('invalid GSTIN blocks readiness and reports gst.valid false', async () => {
    const s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5&gst_number=NOTAGSTIN'))).json()).data;
    expect(s.gst.valid).toBe(false);
    expect(s.reasons).toContain('gst_invalid');
  });

  it('AKT-CPNDROP: a backend-dropped coupon (fell below its min) gates readiness AND names a removable coupon chip', async () => {
    // The reported bug: the coupon stays reserved on the cart, so the place route rejects with
    // "Remove the coupon …" — but the summary set coupon.code=null, so the UI showed no REMOVE and
    // the customer was stuck. Now it blocks Pay with coupon_invalid and names the coupon so the
    // Coupons card can render a REMOVE (removeCode() deletes it by droppedCoupon.id).
    m.viewCheckout.mockResolvedValue({
      grandTotal: 775, weightKg: 1, walletBalance: 0, couponBasis: 775, coupon: null,
      couponDropped: 'below_minimum', droppedCoupon: { code: 'D2MINHIGH', id: '77' }, minimumOrder: null,
    });
    const s = (await (await summaryGET(getReq('/api/checkout/summary?address_id=5'))).json()).data;
    expect(s.ready).toBe(false);
    expect(s.reasons).toContain('coupon_invalid');
    expect(s.coupon).toMatchObject({ code: 'D2MINHIGH', discount_paise: 0, invalidated: true });
  });
});

describe('GET /api/cart — AKT-RESVVIEW reservation flagging', () => {
  const twoInStock = () => ({
    items: [
      { pid: 11, qty: 1, in_stock: true, available: 5, low_stock: false },
      { pid: 22, qty: 1, in_stock: true, available: 3, low_stock: false },
    ],
    unavailable: [], cart_hash: 'H1',
  });
  const reserved = () => ({
    grandTotal: 900, weightKg: 1, walletBalance: 0, couponBasis: 900, coupon: null,
    couponDropped: null, droppedCoupon: null, minimumOrder: null,
    unavailable: [{ pid: 11, qty: 1, name: 'MECHANIC ROBOT Microscope', image: '', reason: 'Product is now out of stock' }],
  });

  it('marks the reserved line out of stock in place, even though get-cart says in stock', async () => {
    m.cartGet.mockResolvedValue(twoInStock());
    m.viewCheckout.mockResolvedValue(reserved());
    const j = await (await cartGET()).json();
    const l11 = j.data.items.find((i: { pid: number }) => i.pid === 11);
    const l22 = j.data.items.find((i: { pid: number }) => i.pid === 22);
    expect(l11).toMatchObject({ in_stock: false, available: 0 });
    expect(l22).toMatchObject({ in_stock: true }); // a healthy line is untouched
    expect(j.data.items).toHaveLength(2); // kept in the list (total stays coherent), not dropped
  });

  it('never view-checks a guest cart (no token)', async () => {
    sessionRef.current = null;
    m.cartGet.mockResolvedValue(twoInStock());
    const j = await (await cartGET()).json();
    expect(m.viewCheckout).not.toHaveBeenCalled();
    expect(j.data.items.every((i: { in_stock: boolean }) => i.in_stock)).toBe(true);
  });

  it('a view-checkout failure leaves the physical-stock cart intact (never blanks the cart)', async () => {
    m.cartGet.mockResolvedValue(twoInStock());
    m.viewCheckout.mockRejectedValue(new Error('backend down'));
    const res = await cartGET();
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.ok).toBe(true);
    expect(j.data.items.every((i: { in_stock: boolean }) => i.in_stock)).toBe(true);
  });
});

describe('/api/cart/coupon', () => {
  it('apply posts total_value = couponBasis from a FRESH view-checkout (no browser amount)', async () => {
    m.viewCheckout.mockResolvedValue({ couponBasis: 850, grandTotal: 800, coupon: null });
    m.applyCoupon.mockResolvedValue({ ok: true, message: 'ok' });
    await couponPOST(postReq('/api/cart/coupon', { code: 'SAVE50' }));
    // applyCoupon(token, uid, code, couponBasis)
    expect(m.applyCoupon).toHaveBeenCalledWith('TKN', UID, 'SAVE50', 850);
  });

  it('remove with no body reads the applied used_coupon_id off the cart', async () => {
    m.viewCheckout.mockResolvedValue({ couponBasis: 900, grandTotal: 900, coupon: { code: 'SAVE50', amount: 50, id: '6637' } });
    m.removeCoupon.mockResolvedValue({ ok: true, message: 'removed' });
    await couponDELETE(delReq('/api/cart/coupon'));
    expect(m.removeCoupon).toHaveBeenCalledWith('TKN', UID, '6637');
  });

  it('remove with an explicit used_coupon_id uses it', async () => {
    m.removeCoupon.mockResolvedValue({ ok: true, message: 'removed' });
    await couponDELETE(delReq('/api/cart/coupon', { used_coupon_id: '777' }));
    expect(m.removeCoupon).toHaveBeenCalledWith('TKN', UID, '777');
  });
});

describe('POST /api/auth/logout — F7', () => {
  it('clears the checkout identity cookie on logout', async () => {
    await placePOST(postReq('/api/checkout/place', base)); // seeds a signed identity for this user
    expect(readIdentity(UID)).not.toBeNull();
    await logoutPOST();
    expect(readIdentity(UID)).toBeNull();   // identity cleared alongside the auth cookie
  });
});
