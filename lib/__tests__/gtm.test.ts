import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { track } from '../gtm';

/**
 * Capture gtag('event', name, params) calls so the GA4 helpers run in node (no jsdom, no GTM).
 * Events now go straight to GA4 via window.gtag('event', …) — flat params, not a {event, ecommerce}
 * dataLayer push.
 */
type Ev = { name: string; params: Record<string, any> };
let events: Ev[];
function setupBrowser() {
  events = [];
  (globalThis as any).window = {
    gtag: (kind: string, name: string, params?: Record<string, any>) => {
      if (kind === 'event') events.push({ name, params: params ?? {} });
    },
  };
}
const last = (): Ev => events[events.length - 1];

beforeEach(setupBrowser);
afterEach(() => { delete (globalThis as any).window; });

describe('GA4 event payloads (lib/gtm track.*)', () => {
  const item = { item_id: '8853', item_name: 'Relife RL-445 0.5mm Solder Wire', price: 69, item_brand: 'Relife', item_category: 'Solder', quantity: 2 };

  it('view_item — INR, value = price, single item', () => {
    track.viewItem(item);
    expect(last()).toEqual({ name: 'view_item', params: { currency: 'INR', value: 69, items: [item] } });
  });

  it('select_item — carries the list name', () => {
    track.selectItem({ item_id: '17', item_name: 'JYD 8224', price: 89 }, 'New Arrivals');
    expect(last().name).toBe('select_item');
    expect(last().params.item_list_name).toBe('New Arrivals');
  });

  it('add_to_cart — value = price × quantity', () => {
    track.addToCart(item); // 69 × 2
    expect(last().name).toBe('add_to_cart');
    expect(last().params.value).toBe(138);
    expect(last().params.currency).toBe('INR');
  });

  it('remove_from_cart — INR + item', () => {
    track.removeFromCart({ item_id: '8853', item_name: 'Solder', price: 69, quantity: 1 });
    expect(last().name).toBe('remove_from_cart');
    expect(last().params.items[0].item_id).toBe('8853');
  });

  it('view_cart — value = Σ price×qty (69×2), no shipping/tax', () => {
    track.viewCart([item]);
    expect(last().name).toBe('view_cart');
    expect(last().params.value).toBe(138);
    expect(last().params.shipping).toBeUndefined();
    expect(last().params.tax).toBeUndefined();
  });

  it('begin_checkout — value = Σ price×qty; shipping/tax/coupon SEPARATE (never folded into value)', () => {
    track.beginCheckout([item], { shipping: 99, tax: 10, coupon: 'AKTREW2K' });
    const p = last().params;
    expect(p.value).toBe(138); // 69×2 — NOT 138+99+10
    expect(p.shipping).toBe(99);
    expect(p.tax).toBe(10);
    expect(p.coupon).toBe('AKTREW2K');
  });

  it('purchase — value = Σ price×qty; transaction_id + shipping + tax separate', () => {
    track.purchase('1700000001', [item], { shipping: 99, tax: 10 });
    const p = last().params;
    expect(p.transaction_id).toBe('1700000001');
    expect(p.value).toBe(138);
    expect(p.shipping).toBe(99);
    expect(p.tax).toBe(10);
  });

  it('the ₹69 items + ₹99 delivery case → value 69, shipping 99 (NOT 168)', () => {
    track.beginCheckout([{ item_id: '1', item_name: 'P', price: 69, quantity: 1 }], { shipping: 99 });
    const p = last().params;
    expect(p.value).toBe(69);
    expect(p.shipping).toBe(99);
    expect(p.value).not.toBe(168);
  });

  it('search — term only, no ecommerce block, no PII', () => {
    track.search('solder wire');
    expect(last()).toEqual({ name: 'search', params: { search_term: 'solder wire' } });
  });

  it('no event payload carries PII keys (email/phone/token/name of a person)', () => {
    track.viewItem(item); track.addToCart(item); track.purchase('t1', [item], { shipping: 99 }); track.search('x');
    const banned = /email|phone|mobile|token|password|auth|otp|card|customer_name|user_id/i;
    for (const ev of events) {
      expect(ev.name).not.toMatch(banned);
      for (const k of Object.keys(ev.params)) expect(k).not.toMatch(banned);
    }
  });

  it('is a safe no-op when gtag is not installed (non-indexable build / blocked script)', () => {
    delete (globalThis as any).window.gtag;
    expect(() => { track.viewItem(item); track.purchase('t', [item]); track.search('x'); }).not.toThrow();
    expect(events).toHaveLength(0);
  });
});
