import { describe, expect, it } from 'vitest';
import type { Product } from '../types';
import { COLLECTIONS, collectionProducts, getCollection } from '../collections';

describe('collections map (ED-1)', () => {
  it('maps the three named collections to the correct api-app-home section keys', () => {
    expect(COLLECTIONS['best-sellers'].keys).toEqual(['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil']);
    expect(COLLECTIONS['new-arrivals'].keys).toEqual(['latest_products']);
    expect(COLLECTIONS['deals'].keys).toEqual(['deals']);
  });

  it('every collection carries a title + description for SEO metadata', () => {
    for (const [slug, def] of Object.entries(COLLECTIONS)) {
      expect(slug).toMatch(/^[a-z-]+$/);
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
    }
  });

  it('best sellers holds every Hot Selling tab, each product once', () => {
    const p = (...ids: number[]) => ids.map((pro_id) => ({ pro_id }) as unknown as Product);
    const sections = [{ key: 'deals', products: p(9) }, { key: 'hot_selling_spare', products: p(3, 1) }, { key: 'hot_selling_tools', products: p(1, 2) }, { key: 'hot_selling_stencil', products: p(4) }];
    expect(collectionProducts(COLLECTIONS['best-sellers'], sections).map((x) => x.pro_id)).toEqual([1, 2, 3, 4]);
  });

  it('getCollection resolves known slugs and returns undefined for unknown', () => {
    expect(getCollection('best-sellers')?.title).toBe('Best Sellers');
    expect(getCollection('nope')).toBeUndefined();
  });
});
