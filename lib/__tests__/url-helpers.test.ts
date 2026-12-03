import { describe, it, expect } from 'vitest';
import { productUrl, categoryUrl, taxonomyUrl, brandUrl, searchUrl } from '@/lib/config';

describe('URL helpers — canonical shapes (SEO parity at cutover)', () => {
  it('productUrl / categoryUrl / brandUrl keep the storefront shapes', () => {
    expect(productUrl('redmi-note-7-on-off')).toBe('/product/details/redmi-note-7-on-off');
    expect(categoryUrl('mobile-repairing-tools')).toBe('/product-category/mobile-repairing-tools');
    expect(brandUrl('mechanic')).toBe('/product-category/popular-brands/mechanic');
  });

  it('taxonomyUrl builds the canonical multi-segment path', () => {
    // top-level category === categoryUrl
    expect(taxonomyUrl('mobile-repairing-tools')).toBe('/product-category/mobile-repairing-tools');
    // subcategory carries the parent (legacy canonical form, not a bare subcat slug)
    expect(taxonomyUrl('mobile-repairing-tools', 'microscope')).toBe(
      '/product-category/mobile-repairing-tools/microscope',
    );
    // sub-subcategory — full three-segment path
    expect(taxonomyUrl('touch-glass-oca-glass', 'touch', 'samsung-touch')).toBe(
      '/product-category/touch-glass-oca-glass/touch/samsung-touch',
    );
  });

  it('taxonomyUrl drops empty segments and encodes each segment', () => {
    expect(taxonomyUrl('a', '', 'c')).toBe('/product-category/a/c');
    expect(taxonomyUrl('a b', 'c&d')).toBe('/product-category/a%20b/c%26d');
  });

  it('searchUrl encodes the query', () => {
    expect(searchUrl('oca glass')).toBe('/search?q=oca%20glass');
  });
});
