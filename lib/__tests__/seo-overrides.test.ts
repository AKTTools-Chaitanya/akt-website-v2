import { describe, expect, it } from 'vitest';
import { SEO_OVERRIDES, seoOverride } from '../seo-overrides';

const EXPECTED = [
  '/product-category/mobile-motherboard',
  '/product-category/mobile-motherboard/donor-motherboard-',
  '/product-category/mobile-motherboard/scrap-motherboard-',
  '/product-category/mobile-repairing-tools/smd-rework-station',
  '/product-category/mobile-repairing-tools',
  '/product/details/flash-f64-ultra-ufs-emmc-programmer-complete-full-kit-set',
];

describe('Phase 5 SEO overrides', () => {
  it('covers the priority pages, keyed by their clean (canonical) pathname', () => {
    for (const k of EXPECTED) expect(SEO_OVERRIDES[k]).toBeDefined();
    expect(seoOverride('/does-not-exist')).toBeUndefined();
  });

  it('titles are brand-free (layout appends "· AKTTOOLS") and a sensible length', () => {
    for (const [, o] of Object.entries(SEO_OVERRIDES)) {
      if (o.title) {
        expect(o.title).not.toMatch(/AKTTOOLS/i);
        expect(o.title.length).toBeLessThanOrEqual(62);
        expect(o.title.length).toBeGreaterThan(5);
      }
    }
  });

  it('descriptions are present where set, non-trivial and not duplicated across pages', () => {
    const descs = Object.values(SEO_OVERRIDES).map((o) => o.description).filter(Boolean) as string[];
    for (const d of descs) expect(d.length).toBeGreaterThan(80);
    expect(new Set(descs).size).toBe(descs.length); // no duplicate descriptions
  });

  it('Batch 3: top-revenue brand pages have factual descriptions', () => {
    const brands = ['mechanic', '2uul-brand', 'sunshine', 'relife', 'maant', 'jtx', 'amaoe', 'oss-team', 'liulon-brand', 'quick', 'ifixes', 'maxx-pamma', 'sugon', 'qianli', 'rf4'];
    for (const b of brands) {
      const o = seoOverride(`/product-category/popular-brands/${b}`);
      expect(o?.description, b).toBeDefined();
      expect(o!.description!.length).toBeGreaterThan(80);
    }
  });

  it('Batch 3: the no-CMS-description subcategory gaps are covered', () => {
    for (const p of [
      '/product-category/mobile-phone-ic/power-ic',
      '/product-category/mobile-repairing-tools/others-professional-tools',
      '/product-category/mobile-spare-parts/speaker-jali',
    ]) {
      expect(seoOverride(p)?.description).toBeDefined();
    }
  });
});
