import { describe, expect, it } from 'vitest';
import { itemListSchema, breadcrumbSchema, buildMetadata, productSchema, absoluteUrl } from '../seo';

describe('itemListSchema', () => {
  it('emits an ItemList with positions and ABSOLUTE PDP urls', () => {
    const s = itemListSchema(
      [
        { name: 'Solder Wire', url: '/product/details/solder' },
        { name: 'Screwdriver', url: '/product/details/screwdriver' },
      ],
      { name: 'Mobile Repairing Tools' },
    ) as any;
    expect(s['@type']).toBe('ItemList');
    expect(s.name).toBe('Mobile Repairing Tools');
    expect(s.numberOfItems).toBe(2);
    expect(s.itemListElement[0]).toMatchObject({ '@type': 'ListItem', position: 1, name: 'Solder Wire' });
    expect(s.itemListElement[0].url).toBe(absoluteUrl('/product/details/solder'));
    expect(s.itemListElement[0].url.startsWith('https://')).toBe(true);
    expect(s.itemListElement[1].position).toBe(2);
  });
});

describe('breadcrumbSchema', () => {
  it('positions start at 1 and items are absolute', () => {
    const s = breadcrumbSchema([
      { name: 'Home', url: '/' },
      { name: 'Mobile Repairing Tools', url: '/product-category/mobile-repairing-tools' },
    ]) as any;
    expect(s['@type']).toBe('BreadcrumbList');
    expect(s.itemListElement.map((x: any) => x.position)).toEqual([1, 2]);
    expect(s.itemListElement[1].item).toBe(absoluteUrl('/product-category/mobile-repairing-tools'));
  });
});

describe('buildMetadata', () => {
  it('sets an absolute self-canonical, OpenGraph + Twitter, and gated robots', () => {
    const m = buildMetadata({ title: 'Mobile Repairing Tools', description: 'desc', path: '/product-category/mobile-repairing-tools' }) as any;
    expect(m.alternates.canonical).toBe(absoluteUrl('/product-category/mobile-repairing-tools'));
    expect(m.openGraph.url).toBe(absoluteUrl('/product-category/mobile-repairing-tools'));
    expect(m.openGraph.title).toBe('Mobile Repairing Tools');
    expect(m.twitter.card).toBe('summary_large_image');
    expect(m.robots).toBeDefined();
  });
  it('noindex:true yields a non-indexable robots directive (refined listings)', () => {
    const m = buildMetadata({ title: 't', path: '/x', noindex: true }) as any;
    expect(m.robots.index).toBe(false);
  });
});

describe('productSchema — accurate, no fabricated reviews/price', () => {
  const base: any = { pro_id: 8853, pro_name: 'Relife RL-445', pro_url: 'relife-rl-445', pro_image: 'https://x/img.jpg', pro_discounted_price: 69, pro_actual_price: 150, sku: 'R445' };
  it('emits Product + Offer (INR, price, availability) and NO aggregateRating without reviews', () => {
    const s = productSchema(base, { brandName: 'Relife' }) as any;
    expect(s['@type']).toBe('Product');
    expect(s.brand).toMatchObject({ '@type': 'Brand', name: 'Relife' });
    expect(s.offers).toMatchObject({ '@type': 'Offer', priceCurrency: 'INR', price: 69 });
    expect(String(s.offers.availability)).toMatch(/InStock|OutOfStock/);
    expect(s.aggregateRating).toBeUndefined();
  });
  it('emits NO Offer when price is unavailable (never a ₹0 offer)', () => {
    const s = productSchema({ ...base, pro_discounted_price: 0, pro_actual_price: 0 }, { priceUnavailable: true }) as any;
    expect(s.offers).toBeUndefined();
  });
});
