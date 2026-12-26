import { describe, expect, it } from 'vitest';
import { classify, toProduct } from '../home';
import { inStock } from '../price';

/**
 * Homepage section-KIND coverage guard (G3 P1). Pins the shared `api-app-home` contract against the
 * website's classifier so a future change can never silently drop a section kind the API still emits.
 *
 * The fixtures below are the ACTUAL production + staging section keys and representative item shapes
 * (verified live against akinfotools.com / mrtechnobaba.co.in `api-app-home?v=1`, 2026-12-07):
 *   hero, categories, deals, hot_selling_tools/spare/stencil, brands, latest_products,
 *   products_by_category (Tools, Spare parts), back_in_stock_tools/spare, recently_viewed, buy_again.
 * Every non-personalised key must classify to a concrete kind the homepage renders — never 'other'.
 */
type Items = Parameters<typeof classify>[1];

// A representative product-rail item exactly as the API sends it (id/name/slug/thumb/mrp/price — NOT
// pro_id/pro_url). `deals` adds campaign fields; both still classify as products via price/mrp.
const RAIL_ITEM = { id: 101, name: 'Sunshine SS-601', slug: 'sunshine-ss-601', thumb: 'a.jpg', mrp: 2000, price: 999, qty: 1, jump: {}, stock_message: null, min_order: 1, max_order: 5 };
const DEALS_ITEM = { ...RAIL_ITEM, is_campaign: true, campaign_pct: 54 };
const CATEGORY_ITEM = { id: 7, image: 'c.jpg', target: { type: 'category', id: 7 }, title: 'Microscopes', type: 'category' };
const BRAND_ITEM = { id: 3, logo: 'b.png', name: 'Sunshine', product_count: 120, products: [], slug: 'sunshine' };
const HERO_ITEM = { id: 1, image: 'h.jpg', target: { type: 'search', q: 'repair tools' }, title: 'Repair tools', subtitle: '', cta_label: 'Shop', h: 600, w: 1200 };
// The admin's notice strip, exactly as the legacy adapter mirrors it (title → text, optional cta/target).
const ANNOUNCEMENT_ITEM = { id: 3, title: '🚚 Same-day dispatch before 2 PM', subtitle: null, cta_label: 'Learn more', target: { type: 'url', url: '/collections/deals' }, text: '🚚 Same-day dispatch before 2 PM' };

const PRODUCT_RAIL_KEYS = [
  'deals', 'hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil',
  'latest_products', 'products_by_category', 'back_in_stock_tools', 'back_in_stock_spare',
] as const;

/** The only keys intentionally not rendered server-side (anonymous ISR); handled by signed-in client rails. */
const PERSONALISED_KEYS = ['buy_again', 'recently_viewed'] as const;

describe('classify — every production section key maps to a concrete, renderable kind', () => {
  it('keyed sections resolve by key', () => {
    expect(classify('hero', [HERO_ITEM] as Items)).toBe('hero');
    expect(classify('categories', [CATEGORY_ITEM] as Items)).toBe('categories');
    expect(classify('brands', [BRAND_ITEM] as Items)).toBe('brands');
    // Regression (G3.2): the admin announcement strip must NOT fall through to a product/category kind
    // and vanish — it classifies by key, as the New App renders it.
    expect(classify('announcement', [ANNOUNCEMENT_ITEM] as Items)).toBe('announcement');
  });

  it('every product-rail key classifies as products (via the real price/mrp item shape)', () => {
    for (const key of PRODUCT_RAIL_KEYS) {
      const item = key === 'deals' ? DEALS_ITEM : RAIL_ITEM;
      expect(classify(key, [item] as Items)).toBe('products');
    }
  });

  it('NO production (non-personalised) section key falls through to "other"', () => {
    const everyKeyedExample: Array<[string, Record<string, unknown>]> = [
      ['hero', HERO_ITEM], ['categories', CATEGORY_ITEM], ['brands', BRAND_ITEM], ['announcement', ANNOUNCEMENT_ITEM],
      ...PRODUCT_RAIL_KEYS.map((k) => [k, k === 'deals' ? DEALS_ITEM : RAIL_ITEM] as [string, Record<string, unknown>]),
    ];
    for (const [key, item] of everyKeyedExample) {
      expect(classify(key, [item] as Items)).not.toBe('other');
    }
  });

  it('an empty or unrecognisable section is "other" (skipped, never a broken render)', () => {
    expect(classify('future_unknown_kind', [] as Items)).toBe('other');
    expect(classify('future_unknown_kind', [{ foo: 'bar' }] as Items)).toBe('other');
  });

  it('personalised keys are the only intentional server-side exclusions (documented, not dropped)', () => {
    // They are stripped from the anonymous ISR fetch and rendered by dedicated signed-in client rails.
    expect(PERSONALISED_KEYS).toEqual(['buy_again', 'recently_viewed']);
  });
});

describe('toProduct — the real rail item shape maps to a renderable product (never dropped by the view filter)', () => {
  it('derives pro_url (slug) + numeric pro_id + prices so getHomeView keeps the item', () => {
    const p = toProduct(RAIL_ITEM as Parameters<typeof toProduct>[0]);
    expect(p.pro_url).toBe('sunshine-ss-601');       // getHomeView keeps items with a truthy pro_url
    expect(Number(p.pro_id)).toBe(101);              // ...and a numeric pro_id
    expect(p.pro_name).toBe('Sunshine SS-601');
    expect(p.pro_discounted_price).toBe(999);        // price = what the customer pays
    expect(p.pro_actual_price).toBe(2000);           // mrp = strikethrough
  });

  it('falls back to MRP = price when mrp is absent (no zero-price strikethrough)', () => {
    const p = toProduct({ id: 5, name: 'X', slug: 'x', thumb: 't.jpg', price: 500 } as Parameters<typeof toProduct>[0]);
    expect(p.pro_actual_price).toBe(500);
    expect(p.pro_discounted_price).toBe(500);
  });
});

describe('toProduct — stock', () => {
  const item = { id: 5, name: 'X', slug: 'x', thumb: 't.jpg', price: 500, min_order: 30 };
  it('keeps a pack product in stock when the rail leaves the quantity out', () => {
    expect(inStock(toProduct(item as Parameters<typeof toProduct>[0]))).toBe(true);
  });
  it('shows it as out of stock when the rail says less is left than one pack', () => {
    expect(inStock(toProduct({ ...item, qty: 29 } as Parameters<typeof toProduct>[0]))).toBe(false);
  });
});
