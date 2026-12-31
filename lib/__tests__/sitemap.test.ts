import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../search', () => ({ getAllProductSlugs: vi.fn(async () => ['solder-wire', 'screwdriver-set']) }));
vi.mock('../catalog', () => ({
  getCategoriesMeta: vi.fn(async () => [{ cat_id: '7', cat_name: 'Mobile Repairing Tools', slug: 'mobile-repairing-tools' }, { cat_id: '14', cat_name: 'Coming Soon', slug: 'comming-soon' }]),
  getBrands: vi.fn(async () => [{ brand_id: '1', brand_name: 'Relife', slug: 'relife' }, { brand_id: '20', brand_name: 'Black Stencil', slug: 'black-stencil' }]),
  getCategoryNav: vi.fn(async () => [
    {
      id: '7',
      name: 'Mobile Repairing Tools',
      slug: 'mobile-repairing-tools',
      href: '/product-category/mobile-repairing-tools',
      subcategories: [
        { id: '2', name: 'Microscopes', slug: 'microscope', href: '/product-category/mobile-repairing-tools/microscope' },
      ],
    },
  ]),
}));

vi.mock('../guide', () => ({ getAllGuides: vi.fn(async () => [{ href: '/blog/ic-guide' }]) }));

import sitemap from '../../app/sitemap';
import { getCategoriesMeta } from '../catalog';
import { getAllGuides } from '../guide';
import { getAllProductSlugs } from '../search';

afterEach(() => vi.clearAllMocks());

describe('sitemap inclusion / exclusion', () => {
  it('includes home, /categories, info pages, products, categories and brands — and EXCLUDES noindex /search', async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    // included
    expect(urls.some((u) => u.endsWith('/'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/categories'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/about-us'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/privacy-policy'))).toBe(true);
    expect(urls.some((u) => u.includes('/product/details/solder-wire'))).toBe(true);
    expect(urls.some((u) => u.includes('/product-category/mobile-repairing-tools'))).toBe(true);
    // canonical two-segment subcategory page is now included
    expect(urls.some((u) => u.endsWith('/product-category/mobile-repairing-tools/microscope'))).toBe(true);
    expect(urls.some((u) => u.includes('/product-category/popular-brands/relife'))).toBe(true);

    // excluded — the two empty pages the owner asked to hide
    expect(urls.filter((u) => /comming-soon|black-stencil/.test(u))).toEqual([]);

    // excluded — /search is noindex,follow
    expect(urls.some((u) => /\/search(\?|$)/.test(u))).toBe(false);

    // every url is absolute
    for (const u of urls) expect(u.startsWith('https://')).toBe(true);
  });

  it.each([
    ['the search index is down', () => vi.mocked(getAllProductSlugs).mockRejectedValueOnce(new Error('down'))],
    ['the search index is empty', () => vi.mocked(getAllProductSlugs).mockResolvedValueOnce([])],
    ['the backend gives no categories', () => vi.mocked(getCategoriesMeta).mockResolvedValueOnce([])],
  ])('errors instead of dropping pages when %s', async (_name, breakIt) => {
    breakIt();
    await expect(sitemap()).rejects.toThrow('Sitemap data unavailable');
  });
});

describe('repair guide', () => {
  it('lists every article, and a fault there never costs the other pages', async () => {
    const paths = async () => (await sitemap()).map((e) => new URL(e.url).pathname);
    expect(await paths()).toEqual(expect.arrayContaining(['/blog', '/blog/ic-guide']));
    vi.mocked(getAllGuides).mockRejectedValueOnce(new Error('down'));
    const without = await paths();
    expect(without.some((p) => p.startsWith('/blog'))).toBe(false);
    expect(without).toContain('/product/details/solder-wire');
  });
});
