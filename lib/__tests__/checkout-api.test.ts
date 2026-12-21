import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mutable mocked config so the read-only guard can be toggled per test.
vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false, authCookieSecret: 'test-secret', cookieSecure: false, minOrderValueInr: 699 } }));

import { config } from '../config';
import {
  viewCheckout, applyCoupon, removeCoupon, submitCheckout, paymentStatus, pickOrderStatus, courierCharges,
  isCouponExpired, shippingRateParam, toPaise, CheckoutUnavailableError, CheckoutRejectedError, dropTransaction,
} from '../checkout-api';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];

function stub(body: unknown, status = 200) {
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
  });
  vi.stubGlobal('fetch', fn);
}
function lastBody(): URLSearchParams {
  return new URLSearchParams(String(calls[calls.length - 1].init.body ?? ''));
}
function lastHeaders(): Record<string, string> {
  return (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;
}

beforeEach(() => { calls = []; config.readOnly = false; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('viewCheckout', () => {
  it('maps the server totals and computes couponBasis = round(cart_taxable + cart_gst)', async () => {
    stub({ status: true, data: {
      cart_sub_total: 900, cart_grand_total: 900, cart_discount: 100, cart_gst: 137.29, cart_taxable: 762.71,
      cart_total_weight: 1.5, coupon_name: 'SAVE50', coupon_amount: 50, used_coupon_id: '6637', wallet_amount: 200,
      mov: 699, mov_satisfied: true, mov_shortfall: 0,
    } });
    const t = await viewCheckout('TKN', 'w_dev');
    expect(t.couponBasis).toBe(Math.round(762.71 + 137.29)); // 900 — the PRE-coupon basis, not the discounted grand
    expect(t.coupon).toEqual({ code: 'SAVE50', amount: 50, id: '6637' });
    expect(t.itemsTotal).toBe(950); // cart_sub_total(900, coupon-netted) + coupon amount(50)
    expect(t.grandTotal).toBe(900);
    expect(t.walletBalance).toBe(200);
    expect(t.minimumOrder).toEqual({ value: 699, met: true, shortfall: 0 });
    // request carries the raw token + device_id
    expect(lastHeaders().Authorization).toBe('TKN');
    expect(lastBody().get('device_id')).toBe('w_dev');
  });

  it('treats a coupon with zero amount or no code as "no coupon"', async () => {
    stub({ status: true, data: { cart_grand_total: 500, coupon_name: 'X', coupon_amount: 0 } });
    expect((await viewCheckout('T', 'd')).coupon).toBeNull();
  });

  it('surfaces a dropped coupon reason without a live coupon', async () => {
    stub({ status: true, data: { cart_grand_total: 500, coupon_dropped_reason: 'below_minimum', coupon_dropped_name: 'SAVE50', coupon_dropped_id: '77' } });
    const t = await viewCheckout('T', 'd');
    expect(t.couponDropped).toBe('below_minimum');
    expect(t.droppedCoupon).toEqual({ code: 'SAVE50', id: '77' });
  });

  it('returns a zeroed view for an empty cart (not an error)', async () => {
    stub({ status: false, message: 'No items in the cart.' });
    const t = await viewCheckout('T', 'd');
    expect(t.grandTotal).toBe(0);
    expect(t.coupon).toBeNull();
  });
});

describe('viewCheckout — AKT-MOVNET (F-1): minimum order on the NET grand total (regression cases)', () => {
  // (1) ₹796 order WITHOUT a coupon → net ₹796 ≥ ₹699 → met.
  it('(1) ₹796 net, no coupon → minimum met', async () => {
    stub({ status: true, data: { cart_sub_total: 796, cart_grand_total: 796, cart_taxable: 796 } });
    expect((await viewCheckout('T', 'd')).minimumOrder).toEqual({ value: 699, met: true, shortfall: 0 });
  });

  // (2) ₹796 order WITH a ₹100 coupon → net ₹696 < ₹699 → NOT met, shortfall ₹3. This is the exact
  // case that used to pass the cart/coupon UI yet die at submit.
  it('(2) ₹796 with a ₹100 coupon → net ₹696 is BELOW the ₹699 minimum (shortfall ₹3)', async () => {
    stub({ status: true, data: { cart_sub_total: 696, cart_grand_total: 696, cart_taxable: 696, coupon_name: 'SAVE100', coupon_amount: 100, used_coupon_id: '42' } });
    expect((await viewCheckout('T', 'd')).minimumOrder).toEqual({ value: 699, met: false, shortfall: 3 });
  });

  // (3) a plain order below the minimum.
  it('(3) a ₹500 order is below the minimum → not met, shortfall ₹199', async () => {
    stub({ status: true, data: { cart_grand_total: 500 } });
    expect((await viewCheckout('T', 'd')).minimumOrder).toEqual({ value: 699, met: false, shortfall: 199 });
  });

  // (4) coupon eligibility vs final-checkout consistency: the SAME net rule the cart applies (see
  // shared-cart.test.ts) is what the checkout summary + pre-place guard read here — one basis, one
  // threshold, so the cart can never say "met" while the final step rejects. When the backend sends a
  // `mov` threshold we adopt that VALUE (admin-owned), but met/shortfall stay on the net grand total.
  it('(4) adopts the backend mov THRESHOLD but keeps the net met/shortfall', async () => {
    stub({ status: true, data: { cart_grand_total: 696, mov: 800, mov_satisfied: false, mov_shortfall: 104 } });
    expect((await viewCheckout('T', 'd')).minimumOrder).toEqual({ value: 800, met: false, shortfall: 104 });
  });

  // (5) THE live-staging F-1 bug (verified 2026-12-21): api-view-checkout computes `mov_satisfied` on the
  // GROSS subtotal (₹796), so it returns mov_satisfied:true even though the NET cart_grand_total is ₹696
  // and submitcheckout rejects it. V2 must NOT relay that gross verdict — it reports met:false (net).
  it('(5) backend mov_satisfied:true (gross) does NOT override the net rule when net < threshold', async () => {
    stub({ status: true, data: { cart_sub_total: 696, cart_grand_total: 696, cart_taxable: 696, coupon_name: 'SAVE100', coupon_amount: 100, used_coupon_id: '42', mov: 699, mov_satisfied: true, mov_shortfall: 0 } });
    expect((await viewCheckout('T', 'd')).minimumOrder).toEqual({ value: 699, met: false, shortfall: 3 });
  });
});

describe('applyCoupon / removeCoupon', () => {
  it('posts total_value = couponBasis (the pre-coupon basket), the code and the user id', async () => {
    stub({ status: true, message: 'Coupon applied.' });
    const r = await applyCoupon('TKN', '227263', 'SAVE50', 900);
    expect(r.ok).toBe(true);
    const b = lastBody();
    expect(b.get('coupon_code')).toBe('SAVE50');
    expect(b.get('total_value')).toBe('900'); // couponBasis, NOT a discounted grand
    expect(b.get('user_id')).toBe('227263');
    expect(lastHeaders().Authorization).toBe('TKN');
  });

  it('remove posts the used_coupon_id (the reservation), never the code', async () => {
    stub({ status: true, message: 'Removed.' });
    await removeCoupon('T', '227263', '6637');
    expect(lastBody().get('used_coupon_id')).toBe('6637');
  });

  it('a business rejection comes back ok:false with the server message', async () => {
    stub({ status: false, message: 'Coupon code is expired' });
    const r = await applyCoupon('T', '1', 'OLD', 900);
    expect(r).toEqual({ ok: false, message: 'Coupon code is expired' });
  });

  it('is blocked by the read-only guard', async () => {
    config.readOnly = true;
    stub({ status: true });
    await expect(applyCoupon('T', '1', 'X', 900)).rejects.toThrow(/read-only/);
  });
});

describe('submitCheckout', () => {
  const base = {
    userId: '227263', email: 'a@b.com', deviceId: 'w_dev', addressId: '59301',
    serverGrandTotal: 900, shippingRate: '99-Delhivery', useWallet: false, clientOrderRef: 'web1-abc-deadbeef',
  };

  it('builds the exact wire body; payment_type reflects the wallet toggle', async () => {
    stub({ status: true, data: { order_id: '2272631796', order_reponse: { payment_session_id: 'sess_123', cf_order_id: 'cf_1' } } });
    const r = await submitCheckout('TKN', { ...base, useWallet: true, couponName: 'SAVE50', usedCouponId: '6637' });
    const b = lastBody();
    expect(b.get('total')).toBe('900');
    expect(b.get('shippingrate')).toBe('99-Delhivery');
    expect(b.get('payment_type')).toBe('wallet');
    expect(b.get('client_order_ref')).toBe('web1-abc-deadbeef');
    expect(b.get('customaddress')).toBe('59301');
    expect(b.get('used_coupon_name')).toBe('SAVE50');
    expect(b.get('used_coupon_id')).toBe('6637');
    expect(r.orderId).toBe('2272631796');
    expect(r.paymentSessionId).toBe('sess_123'); // reads order_reponse (sic) — the production spelling
    expect(r.alreadyPaid).toBe(false);
  });

  it('payment_type is cashfree when the wallet is off', async () => {
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's' } } });
    await submitCheckout('T', base);
    expect(lastBody().get('payment_type')).toBe('cashfree');
  });

  it('omits GST unless BOTH company and number are present (half a pair never ships)', async () => {
    stub({ status: true, data: { order_id: '1', order_reponse: {} } });
    await submitCheckout('T', { ...base, gstCompany: 'Acme', gstNumber: null });
    expect(lastBody().has('company_name')).toBe(false);
    expect(lastBody().has('gst_number')).toBe(false);
  });

  it('reads the duplicate reply as alreadyPaid, not an error', async () => {
    stub({ status: false, duplicate: true, order_id: '999' });
    const r = await submitCheckout('T', base);
    expect(r.alreadyPaid).toBe(true);
    expect(r.orderId).toBe('999');
  });

  it('AKT-WALONLY: a fully wallet-funded reply (payment_type:Wallet, no session) is alreadyPaid', async () => {
    // sendOrderByWallet reply: paid at placement, no Cashfree leg, amount is the settled total.
    stub({ status: true, order_id: '2074841796234249', amount: 1097, payment_type: 'Wallet', message: 'Order 2074841796234249 Created Successfully' });
    const r = await submitCheckout('T', { ...base, useWallet: true });
    expect(r.alreadyPaid).toBe(true);
    expect(r.paymentSessionId).toBeNull();        // nothing to open — no session exists
    expect(r.orderId).toBe('2074841796234249');
    expect(r.orderAmount).toBe(1097);             // backend's own `amount`, shown as the paid figure
    expect(r.recovery).toBeNull();
  });

  it('AKT-WALONLY: a Cashfree reply (payment_type:Cashfree + order_reponse) is NOT wallet-paid', async () => {
    stub({ status: true, payment_type: 'Cashfree', order_id: '1', order_reponse: { payment_session_id: 'sess_x', order_amount: 500 } });
    const r = await submitCheckout('T', base);
    expect(r.alreadyPaid).toBe(false);            // partial/online order still goes through the SDK
    expect(r.paymentSessionId).toBe('sess_x');
  });

  it('surfaces the explicit recovery signals', async () => {
    stub({ status: false, recovery: 'reconcile-required', order_id: '5', message: 'needs review' });
    const r = await submitCheckout('T', base);
    expect(r.recovery).toBe('reconcile-required');
    expect(r.orderId).toBe('5');
  });

  it('AKT-CHECKOUT4XX: a well-formed 2xx status:false is a BUSINESS rejection, not an outage', async () => {
    stub({ status: false, message: 'You need to purchase more item due to purchase item minimum order value is ₹699' });
    await expect(submitCheckout('T', base)).rejects.toBeInstanceOf(CheckoutRejectedError);
    stub({ status: false, message: 'boom' });
    await expect(submitCheckout('T', base)).rejects.toMatchObject({ name: 'CheckoutRejectedError', backendMessage: 'boom' });
  });

  it('AKT-CHECKOUT4XX: a non-2xx status:false IS a genuine upstream failure → CheckoutUnavailableError', async () => {
    stub({ status: false, message: 'bad gateway' }, 503);
    await expect(submitCheckout('T', base)).rejects.toBeInstanceOf(CheckoutUnavailableError);
  });
});

describe('submitCheckout — authoritative order_amount (F4 / AKT-CFAMT)', () => {
  const base = { userId: '1', email: 'a@b.com', deviceId: 'd', addressId: '5', serverGrandTotal: 900, shippingRate: '99-X', useWallet: true, clientOrderRef: 'web1-a-b' };
  it('parses a valid order_amount (incl. a genuine 0 for a full-wallet order)', async () => {
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's', order_amount: 400 } } });
    expect((await submitCheckout('T', base)).orderAmount).toBe(400);
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's', order_amount: 0 } } });
    expect((await submitCheckout('T', base)).orderAmount).toBe(0); // 0 is a real amount, not "missing"
  });
  it('returns null for a MISSING amount (caller must not fabricate one)', async () => {
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's' } } });
    expect((await submitCheckout('T', base)).orderAmount).toBeNull();
  });
  it('returns null for a MALFORMED or NEGATIVE amount', async () => {
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's', order_amount: 'abc' } } });
    expect((await submitCheckout('T', base)).orderAmount).toBeNull();
    stub({ status: true, data: { order_id: '1', order_reponse: { payment_session_id: 's', order_amount: -50 } } });
    expect((await submitCheckout('T', base)).orderAmount).toBeNull();
  });
  it('reads order_amount from a duplicate reply when present', async () => {
    stub({ status: false, duplicate: true, order_id: '9', order_reponse: { order_amount: 611 } });
    const r = await submitCheckout('T', base);
    expect(r.alreadyPaid).toBe(true);
    expect(r.orderAmount).toBe(611);
  });
});

describe('paymentStatus', () => {
  it('keys on the AKT order_id and upper-cases the status', async () => {
    stub({ status: true, data: { order_status: 'active' } }); // legacy top-level fallback
    const r = await paymentStatus('2272631796');
    expect(lastBody().get('cashfree_order_id')).toBe('2272631796');
    expect(lastBody().get('type')).toBe('order');
    expect(r.orderStatus).toBe('ACTIVE');
  });

  it('P1b: reads the REAL backend contract — nested order_reponse.order_status (raw top level)', async () => {
    // The live backend returns { status, message, order_reponse: { order_status } } with NO data wrapper.
    stub({ status: true, message: '', order_reponse: { order_id: '1', order_status: 'PAID' } });
    const r = await paymentStatus('2074841796225428');
    expect(r.orderStatus).toBe('PAID'); // before the fix this was '' → PAID never detected
  });
});

describe('pickOrderStatus (P1b) — nested-first, with legacy fallbacks', () => {
  const ro = (s: unknown) => ({ status: true, message: '', order_reponse: { order_id: '1', order_status: s } });
  it('reads nested ACTIVE/PAID/TERMINATED/EXPIRED from raw.order_reponse, upper-cased', () => {
    expect(pickOrderStatus(ro('active'))).toBe('ACTIVE');
    expect(pickOrderStatus(ro('PAID'))).toBe('PAID');
    expect(pickOrderStatus(ro('Terminated'))).toBe('TERMINATED');
    expect(pickOrderStatus(ro('expired'))).toBe('EXPIRED');
  });
  it('reads nested status when it arrives data-wrapped too', () => {
    expect(pickOrderStatus({}, { order_reponse: { order_status: 'PAID' } })).toBe('PAID');
  });
  it('falls back to the legacy top-level data/raw order_status', () => {
    expect(pickOrderStatus({}, { order_status: 'active' })).toBe('ACTIVE');
    expect(pickOrderStatus({ order_status: 'paid' })).toBe('PAID');
  });
  it('nested wins over the top-level fallback', () => {
    expect(pickOrderStatus(ro('PAID'), { order_status: 'active' })).toBe('PAID');
  });
  it('missing / unknown / malformed → empty string (classified UNKNOWN, never a verdict)', () => {
    expect(pickOrderStatus({})).toBe('');
    expect(pickOrderStatus({ status: true, message: 'x' })).toBe('');
    expect(pickOrderStatus({ order_reponse: null as unknown as Record<string, unknown> })).toBe('');
    expect(pickOrderStatus({ order_reponse: {} })).toBe('');
  });
});

describe('courierCharges + helpers', () => {
  it('maps fast + common options', async () => {
    stub({ status: true, data: {
      fast_delivery_charges: { courier_name: 'Borzo', shippingrate: 150, etd: 'Today' },
      common_shipping_charges: [{ courier_name: 'Delhivery', shippingrate: 99, etd: '2-3 days' }],
    } });
    const opts = await courierCharges({ weightKg: 1, pincode: '110001', address: 'x', phone: '9' });
    expect(opts).toHaveLength(2);
    expect(opts[0]).toMatchObject({ courier: 'Borzo', charge: 150, kind: 'fast' });
    expect(opts[1]).toMatchObject({ courier: 'Delhivery', charge: 99, kind: 'standard' });
    expect(shippingRateParam(opts[1])).toBe('99-Delhivery');
  });

  it('isCouponExpired mirrors the server <= rule (TODAY is expired; blank is expired)', () => {
    expect(isCouponExpired('2020-01-01', '2026-12-01')).toBe(true);
    expect(isCouponExpired('2026-12-01', '2026-12-01')).toBe(true); // <=
    expect(isCouponExpired('2027-01-01', '2026-12-01')).toBe(false);
    expect(isCouponExpired('', '2026-12-01')).toBe(true);
  });

  it('toPaise rounds to the nearest paisa', () => {
    expect(toPaise(99)).toBe(9900);
    expect(toPaise(1046.72)).toBe(104672);
  });
});

describe('dropTransaction — D1 shared-API parity (api-dropped-cashfree-transactions)', () => {
  it('posts {order_id, status} with the raw auth token (no Bearer) to the shared endpoint', async () => {
    stub({ status: true, wallet_released: true, release_reason: 'released', order_terminal: true, terminal_reason: 'dropped' });
    await dropTransaction('TKN', 'AKT123', 'RECONCILE');
    expect(calls[calls.length - 1].url).toBe('https://test.local/api-dropped-cashfree-transactions');
    expect(lastBody().get('order_id')).toBe('AKT123');
    expect(lastBody().get('status')).toBe('RECONCILE');
    expect(lastHeaders().Authorization).toBe('TKN'); // raw, no "Bearer"
  });

  it('released + terminal: strictly-true mapping of a confirmed release (DROPPED payment)', async () => {
    stub({ status: true, wallet_released: true, release_reason: 'released', order_terminal: true, terminal_reason: 'dropped' });
    expect(await dropTransaction('TKN', 'o1', 'RECONCILE')).toEqual({ released: true, reason: 'released', terminal: true, terminalReason: 'dropped' });
  });

  it('transient refusal (webhook-busy): NOT released, NOT terminal — the order stays open (PENDING)', async () => {
    stub({ status: true, wallet_released: false, release_reason: 'webhook-busy', order_terminal: false });
    expect(await dropTransaction('TKN', 'o1', 'RECONCILE')).toEqual({ released: false, reason: 'webhook-busy', terminal: false, terminalReason: '' });
  });

  it('refuse:backend-paid: never released (a LATE SUCCESS is protected)', async () => {
    stub({ status: true, wallet_released: false, release_reason: 'refuse:backend-paid', order_terminal: false });
    const r = await dropTransaction('TKN', 'o1', 'RECONCILE');
    expect(r.released).toBe(false);
    expect(r.reason).toBe('refuse:backend-paid');
  });

  it('unpatched backend (no fields) → released:false, reason:"unknown", not terminal', async () => {
    stub({ status: true });
    expect(await dropTransaction('TKN', 'o1', 'RECONCILE')).toEqual({ released: false, reason: 'unknown', terminal: false, terminalReason: '' });
  });

  it('a non-string/newer terminal_reason is read as "" (only the known words may change a screen)', async () => {
    stub({ status: true, wallet_released: true, release_reason: 'released', order_terminal: true, terminal_reason: 'brand-new-word' });
    expect((await dropTransaction('TKN', 'o1', 'RECONCILE')).terminalReason).toBe('');
  });

  it('a network fault resolves to the unreachable default — never throws into the UI', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await dropTransaction('TKN', 'o1', 'RECONCILE')).toEqual({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
  });

  it('read-only guard blocks the write (it is not a read) → unreachable, nothing sent', async () => {
    config.readOnly = true;
    stub({ status: true, wallet_released: true });
    const r = await dropTransaction('TKN', 'o1', 'RECONCILE');
    expect(r).toEqual({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
    expect(calls).toHaveLength(0); // the guard threw before fetch
  });
});
