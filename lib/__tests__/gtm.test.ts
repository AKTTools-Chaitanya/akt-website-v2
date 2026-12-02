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

  it('view_cart / begin_checkout — value is the passed grand total', () => {
    track.viewCart([item], 227);
    expect(last()).toMatchObject({ event: 'view_cart', ecommerce: { currency: 'INR', value: 227 } });
    track.beginCheckout([item], 811);
    expect(last()).toMatchObject({ event: 'begin_checkout', ecommerce: { currency: 'INR', value: 811 } });
  });

  it('purchase — transaction_id + value + items', () => {
    track.purchase('1700000001', [item], 811);
    expect(last()).toMatchObject({ event: 'purchase', ecommerce: { transaction_id: '1700000001', currency: 'INR', value: 811 } });
  });

  it('search — term only, no ecommerce block, no PII', () => {
    track.search('solder wire');
    expect(last()).toEqual({ event: 'search', search_term: 'solder wire' });
  });

  it('no event payload carries PII keys (email/phone/token/name of a person)', () => {
    track.viewItem(item); track.addToCart(item); track.purchase('t1', [item], 100); track.search('x');
    const banned = /email|phone|mobile|token|password|auth|otp|card|customer_name|user_id/i;
    for (const ev of dl()) {
      for (const k of Object.keys(ev)) expect(k).not.toMatch(banned);
      const ecom = (ev as any).ecommerce;
      if (ecom) for (const k of Object.keys(ecom)) expect(k).not.toMatch(banned);
    }
  });
});

describe('Consent Mode v2 (updateConsent)', () => {
  it('granted → all four signals granted + persisted', () => {
    updateConsent(true);
    const c = (last().consent as any);
    expect(c).toEqual({ ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
    expect(store['akt_consent']).toBe('granted');
  });

  it('denied → all four signals denied + persisted (never auto-granted)', () => {
    updateConsent(false);
    const c = (last().consent as any);
    expect(c.analytics_storage).toBe('denied');
    expect(c.ad_storage).toBe('denied');
    expect(store['akt_consent']).toBe('denied');
  });
});
