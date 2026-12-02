import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { track, gtmPush, updateConsent } from '../gtm';

/** Minimal browser globals so the dataLayer/consent helpers run in node (no jsdom dependency). */
type DL = Record<string, unknown>;
let store: Record<string, string>;
function setupBrowser() {
  store = {};
  (globalThis as any).window = { dataLayer: [] as DL[] };
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };
}
const dl = (): DL[] => ((globalThis as any).window.dataLayer as DL[]);
const last = (): any => dl()[dl().length - 1];

beforeEach(setupBrowser);
afterEach(() => { delete (globalThis as any).window; delete (globalThis as any).localStorage; });

describe('GA4 event payloads (lib/gtm track.*)', () => {
  const item = { item_id: '8853', item_name: 'Relife RL-445 0.5mm Solder Wire', price: 69, item_brand: 'Relife', item_category: 'Solder', quantity: 2 };

  it('view_item — INR, value = price, single item', () => {
    track.viewItem(item);
    expect(last()).toEqual({ event: 'view_item', ecommerce: { currency: 'INR', value: 69, items: [item] } });
  });

  it('select_item — carries the list name', () => {
    track.selectItem({ item_id: '17', item_name: 'JYD 8224', price: 89 }, 'New Arrivals');
    expect(last().event).toBe('select_item');
    expect((last().ecommerce as any).item_list_name).toBe('New Arrivals');
  });

  it('add_to_cart — value = price × quantity', () => {
    track.addToCart(item); // 69 × 2
    expect(last().event).toBe('add_to_cart');
    expect((last().ecommerce as any).value).toBe(138);
    expect((last().ecommerce as any).currency).toBe('INR');
  });

  it('remove_from_cart — INR + item', () => {
    track.removeFromCart({ item_id: '8853', item_name: 'Solder', price: 69, quantity: 1 });
    expect(last().event).toBe('remove_from_cart');
    expect((last().ecommerce as any).items[0].item_id).toBe('8853');
  });

  it('view_cart — value = Σ price×qty (69×2), no shipping/tax', () => {
    track.viewCart([item]);
    const e = last().ecommerce as any;
    expect(last().event).toBe('view_cart');
    expect(e.value).toBe(138);
    expect(e.shipping).toBeUndefined();
    expect(e.tax).toBeUndefined();
  });

  it('begin_checkout — value = Σ price×qty; shipping/tax/coupon SEPARATE (never folded into value)', () => {
    track.beginCheckout([item], { shipping: 99, tax: 10, coupon: 'AKTREW2K' });
    const e = last().ecommerce as any;
    expect(e.value).toBe(138); // 69×2 — NOT 138+99+10
    expect(e.shipping).toBe(99);
    expect(e.tax).toBe(10);
    expect(e.coupon).toBe('AKTREW2K');
  });

  it('purchase — value = Σ price×qty; transaction_id + shipping + tax separate', () => {
    track.purchase('1700000001', [item], { shipping: 99, tax: 10 });
    const e = last().ecommerce as any;
    expect(e.transaction_id).toBe('1700000001');
    expect(e.value).toBe(138);
    expect(e.shipping).toBe(99);
    expect(e.tax).toBe(10);
  });

  it("the ₹69 items + ₹99 delivery case → value 69, shipping 99 (NOT 168)", () => {
    track.beginCheckout([{ item_id: '1', item_name: 'P', price: 69, quantity: 1 }], { shipping: 99 });
    const e = last().ecommerce as any;
    expect(e.value).toBe(69);
    expect(e.shipping).toBe(99);
    expect(e.value).not.toBe(168);
  });

  it('search — term only, no ecommerce block, no PII', () => {
    track.search('solder wire');
    expect(last()).toEqual({ event: 'search', search_term: 'solder wire' });
  });

  it('no event payload carries PII keys (email/phone/token/name of a person)', () => {
    track.viewItem(item); track.addToCart(item); track.purchase('t1', [item], { shipping: 99 }); track.search('x');
    const banned = /email|phone|mobile|token|password|auth|otp|card|customer_name|user_id/i;
    for (const ev of dl()) {
      for (const k of Object.keys(ev)) expect(k).not.toMatch(banned);
      const ecom = (ev as any).ecommerce;
      if (ecom) for (const k of Object.keys(ecom)) expect(k).not.toMatch(banned);
    }
  });
});

describe('Consent Mode v2 (updateConsent) — analytics and ads are SEPARATE', () => {
  it('accept all → analytics + all three ad signals granted; persisted as JSON', () => {
    updateConsent({ analytics: true, ads: true });
    expect(last().consent).toEqual({ ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
    expect(JSON.parse(store['akt_consent'])).toEqual({ analytics: true, ads: true });
  });

  it('analytics only → analytics_storage granted but ALL ad signals stay denied (no silent ad grant)', () => {
    updateConsent({ analytics: true, ads: false });
    const c = last().consent as any;
    expect(c.analytics_storage).toBe('granted');
    expect(c.ad_storage).toBe('denied');
    expect(c.ad_user_data).toBe('denied');
    expect(c.ad_personalization).toBe('denied');
    expect(JSON.parse(store['akt_consent'])).toEqual({ analytics: true, ads: false });
  });

  it('decline → everything denied (never auto-granted)', () => {
    updateConsent({ analytics: false, ads: false });
    const c = last().consent as any;
    expect(c.analytics_storage).toBe('denied');
    expect(c.ad_storage).toBe('denied');
    expect(JSON.parse(store['akt_consent'])).toEqual({ analytics: false, ads: false });
  });
});
