import { describe, expect, it } from 'vitest';
import { COLLECTIONS, getCollection } from '../collections';

describe('collections map (ED-1)', () => {
  it('maps the three named collections to the correct api-app-home section keys', () => {
    expect(COLLECTIONS['best-sellers'].key).toBe('hot_selling_tools');
    expect(COLLECTIONS['new-arrivals'].key).toBe('latest_products');
    expect(COLLECTIONS['deals'].key).toBe('deals');
  });

  it('every collection carries a title + description for SEO metadata', () => {
    for (const [slug, def] of Object.entries(COLLECTIONS)) {
      expect(slug).toMatch(/^[a-z-]+$/);
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
    }
  });

  it('getCollection resolves known slugs and returns undefined for unknown', () => {
    expect(getCollection('best-sellers')?.key).toBe('hot_selling_tools');
    expect(getCollection('nope')).toBeUndefined();
  });
});
