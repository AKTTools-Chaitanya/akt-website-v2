import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  itemFromCartLine,
  itemFromCartItem,
  itemsValue,
  purchaseEligible,
  firePurchaseIfPaid,
  wasPurchaseFired,
  type PaymentStatusResp,
} from '../analytics';

// purchase now reaches GA4 via gtag('event','purchase', params) (not a {event, ecommerce} dataLayer
// push), so the harness captures gtag calls. localStorage backs the persistent per-order dedup.
type Ev = { name: string; params: Record<string, any> };
let events: Ev[];
let store: Record<string, string>;
function setupBrowser() {
  store = {};
  events = [];
  (globalThis as any).window = {
    gtag: (kind: string, name: string, params?: Record<string, any>) => {
      if (kind === 'event') events.push({ name, params: params ?? {} });
    },
  };
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };
}
const purchaseEvents = (): Ev[] => events.filter((e) => e.name === 'purchase');
beforeEach(setupBrowser);
afterEach(() => { delete (globalThis as any).window; delete (globalThis as any).localStorage; });

describe('item mappers (server-authoritative prices; no fabricated brand/category)', () => {
  it('itemFromCartLine maps pid/name/unit_paise/qty and omits brand/category', () => {
    const it = itemFromCartLine({ pid: 8853, name: 'Solder', unit_paise: 6900, qty: 2 } as any);
    expect(it).toEqual({ item_id: '8853', item_name: 'Solder', price: 69, quantity: 2 });
    expect('item_brand' in it).toBe(false);
    expect('item_category' in it).toBe(false);
  });
  it('itemFromCartItem maps id/name/price/qty', () => {
    expect(itemFromCartItem({ id: '17', name: 'JYD', price: 89, qty: 3 })).toEqual({ item_id: '17', item_name: 'JYD', price: 89, quantity: 3 });
  });
  it('itemsValue sums price × quantity', () => {
    expect(itemsValue([{ item_id: 'a', item_name: 'A', price: 69, quantity: 2 }, { item_id: 'b', item_name: 'B', price: 89, quantity: 1 }])).toBe(227);
  });
});

describe('purchaseEligible — ONLY backend-confirmed PAID', () => {
  const resp = (data: Record<string, unknown>, ok = true): PaymentStatusResp => ({ ok, data });
  it('true only when ok && data.paid === true (order_status PAID)', () => {
    expect(purchaseEligible(resp({ order_status: 'PAID', paid: true }))).toBe(true);
  });
  it('AKT-WALONLY: the placement-confirmed status PurchaseTracker builds (confirmedPaid) is eligible', () => {
    // A wallet-only order has no Cashfree order, so /api/payment/status can\'t resolve it; the tracker
    // fires on the backend\'s placement-time PAID instead, via exactly this synthetic envelope.
    expect(purchaseEligible({ ok: true, data: { order_id: '2074841796236207', order_status: 'PAID', paid: true } })).toBe(true);
  });
  it('false for ACTIVE, PENDING, TERMINATED, EXPIRED, USER_DROPPED (paid:false)', () => {
    for (const s of ['ACTIVE', 'PENDING', 'TERMINATED', 'EXPIRED', 'USER_DROPPED']) {
      expect(purchaseEligible(resp({ order_status: s, paid: false }))).toBe(false);
    }
  });
  it('false for an unreadable/failed status (ok:false), null, or missing paid', () => {
    expect(purchaseEligible(resp({ order_status: 'PAID', paid: true }, false))).toBe(false);
    expect(purchaseEligible(null)).toBe(false);
    expect(purchaseEligible(resp({ order_status: 'ACTIVE' }))).toBe(false);
  });
});

describe('firePurchaseIfPaid — fires once on PAID, deduped across refresh/navigation', () => {
  const items = [{ item_id: '8853', item_name: 'Solder', price: 69, quantity: 2 }];
  const paid: PaymentStatusResp = { ok: true, data: { order_status: 'PAID', paid: true } };

  it('fires purchase once; value = Σ price×qty (138), shipping/tax separate; then dedups', () => {
    const fired1 = firePurchaseIfPaid({ status: paid, orderId: '1700000001', items, extras: { shipping: 99, tax: 10 } });
    expect(fired1).toBe(true);
    const purchases = purchaseEvents();
    expect(purchases).toHaveLength(1);
    const e = purchases[0].params as any;
    expect(e.transaction_id).toBe('1700000001');
    expect(e.value).toBe(138); // 69×2, NOT 138+99+10
    expect(e.shipping).toBe(99);
    expect(e.tax).toBe(10);
    expect(wasPurchaseFired('1700000001')).toBe(true);

    // Simulate a refresh/navigation: the persisted mark blocks a second send.
    const fired2 = firePurchaseIfPaid({ status: paid, orderId: '1700000001', items, extras: { shipping: 99, tax: 10 } });
    expect(fired2).toBe(false);
    expect(purchaseEvents()).toHaveLength(1);
  });

  it('never fires for a non-PAID status (ACTIVE/PENDING/TERMINATED/EXPIRED/USER_DROPPED)', () => {
    for (const s of ['ACTIVE', 'PENDING', 'TERMINATED', 'EXPIRED', 'USER_DROPPED']) {
      const r = firePurchaseIfPaid({ status: { ok: true, data: { order_status: s, paid: false } }, orderId: `o-${s}`, items, extras: {} });
      expect(r).toBe(false);
    }
    expect(purchaseEvents()).toHaveLength(0);
  });

  it('never fires for an unreadable status', () => {
    expect(firePurchaseIfPaid({ status: { ok: false }, orderId: 'o-err', items, extras: {} })).toBe(false);
    expect(purchaseEvents()).toHaveLength(0);
  });
});
