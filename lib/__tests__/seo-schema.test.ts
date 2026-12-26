import { describe, expect, it } from 'vitest';
import { itemListSchema, breadcrumbSchema, buildMetadata, productSchema, productTitle, stripSiteName, websiteSchema, absoluteUrl } from '../seo';
import { SEO_OVERRIDES } from '../seo-overrides';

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

describe('titles', () => {
  it('adds the brand only when the product name does not already carry it', () => {
    expect(productTitle('MAANT ME-02 Reverse Separation Pad', 'MaAnt')).toBe('MAANT ME-02 Reverse Separation Pad');
    expect(productTitle('2UUL DA67 Press Plate', '2UUL Brand')).toBe('2UUL DA67 Press Plate');
    expect(productTitle('MECHANIC IMove 01 STENCIL', 'Mechanic Stencil')).toBe('MECHANIC IMove 01 STENCIL');
    expect(productTitle('D9 Soldering Tip ', 'Quick')).toBe('D9 Soldering Tip — Quick');
    expect(productTitle('Samsung A15 Lcd Flex', 'Other')).toBe('Samsung A15 Lcd Flex');
    expect(productTitle('Cutting Wire', 'Combo Offer')).toBe('Cutting Wire');
    expect(productTitle('98611 IC', null)).toBe('98611 IC');
  });
  it('drops a trailing site name so it never appears twice, and leaves other titles alone', () => {
    expect(stripSiteName('Buy Mobile Accessories at Wholesale Prices | AK Info Tools')).toBe('Buy Mobile Accessories at Wholesale Prices');
    expect(stripSiteName('BGA Reballing Stencils Wholesale | Akinfo Tools')).toBe('BGA Reballing Stencils Wholesale');
    expect(stripSiteName('Mobile Repairing Software | Activation/Renew Code Software')).toBe('Mobile Repairing Software | Activation/Renew Code Software');
    expect(stripSiteName('Akinfo Tools (AKT Tools) — Mobile & Laptop Repair Tools')).toBe('Akinfo Tools (AKT Tools) — Mobile & Laptop Repair Tools');
  });
  it('hand-written titles are unique and never carry the site name', () => {
    const titles = Object.values(SEO_OVERRIDES).map((o) => o.title).filter(Boolean) as string[];
    expect(new Set(titles).size).toBe(titles.length);
    for (const t of titles) expect(stripSiteName(t)).toBe(t);
  });
  it('tells Google the name customers search for', () => {
    expect((websiteSchema() as any).name).toBe('Akinfo Tools');
    expect((websiteSchema() as any).alternateName).toContain('AK Info Tools');
  });
  it('product data uses the product id as sku and every gallery photo', () => {
    const s = productSchema({ pro_id: 19, pro_name: 'X', pro_url: 'x', pro_image: 'https://x/1.jpg', pro_discounted_price: 98, sku: '105' } as any, { images: ['https://x/1.jpg', 'https://x/2.jpg'] }) as any;
    expect(s.sku).toBe('19');
    expect(s.image).toHaveLength(2);
  });
});

describe('returns', () => {
  it('sends Google the same rule the returns page states: 7 days, customer pays', () => {
    const s = productSchema({ pro_id: 19, pro_name: 'X', pro_url: 'x', pro_image: '', pro_discounted_price: 98 } as any) as any;
    expect(s.offers.hasMerchantReturnPolicy).toMatchObject({ merchantReturnDays: 7, returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility', applicableCountry: 'IN' });
  });
});
