import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getCategoryNav, resolveListing, withSubcategoryImages } from '../catalog';

// unstable_cache needs no Next request context in these unit tests — pass the fn straight through.
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn }));

// Minimal 3-level tree mirroring the real api-categories-relationship shape.
const TREE = {
  data: {
    categories: [
      {
        category_id: '5',
        category_name: 'Mobile Repairing Tools',
        category_slug: 'mobile-repairing-tools',
        Subcategories: [
          {
            subcategory_id: '7',
            subcategory_name: 'LCD Screen Separator Machines',
            subcategory_slug: 'screen-separators',
            Subsubcategories: [
              { subsubcategory_id: '143', subsubcategory_name: 'Realme Lcd Connector', subsubcategory_slug: 'realme-lcd-connector' },
            ],
          },
          { subcategory_id: '3', subcategory_name: 'Microscopes', subcategory_slug: 'microscope', Subsubcategories: [] },
        ],
      },
    ],
  },
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = String(url);
      const body = u.includes('api-category-subcategories')
        ? {
            data: {
              img_path: 'https://x/cat/',
              subcategories: [
                // DESC order + a stray id — proves we consume this ONLY as an id→image map, never for order.
                { scat_id: '3', scat_name: 'Microscopes', scat_image: 'm.png' },
                { scat_id: '7', scat_name: 'LCD Screen Separator Machines', scat_image: 's.png' },
                { scat_id: '999', scat_name: 'Ghost', scat_image: 'ghost.png' },
              ],
            },
          }
        : u.includes('api-categories-relationship')
          ? TREE
          : u.includes('api-brands')
            ? { data: { brands: [] } }
            : u.includes('api-categories')
              ? { data: [] }
              : { data: {} };
      return { ok: true, json: async () => body } as any;
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('getCategoryNav — two browsable levels with canonical hrefs', () => {
  it('maps the tree to category → subcategory with parent-qualified hrefs, order preserved', async () => {
    const nav = await getCategoryNav();
    expect(nav).toHaveLength(1);
    expect(nav[0]).toMatchObject({ slug: 'mobile-repairing-tools', href: '/product-category/mobile-repairing-tools' });
    // ordering preserved (screen-separators before microscope, as the API returns them)
    expect(nav[0].subcategories.map((s) => s.slug)).toEqual(['screen-separators', 'microscope']);
    expect(nav[0].subcategories[0].href).toBe('/product-category/mobile-repairing-tools/screen-separators');
  });
});

describe('resolveListing — canonical paths, rail, honest 3rd level', () => {
  it('category: canonical single-segment + subNav of its subcategories (none active)', async () => {
    const l = await resolveListing(['mobile-repairing-tools']);
    expect(l?.kind).toBe('category');
    expect(l?.canonicalPath).toBe('/product-category/mobile-repairing-tools');
    expect(l?.catId).toBe(5);
    expect(l?.subNav?.activeSlug).toBeUndefined();
    expect(l?.subNav?.items.map((i) => i.slug)).toEqual(['screen-separators', 'microscope']);
  });

  it('subcategory: canonical two-segment + 3-crumb trail + rail highlights itself + pins scat_id', async () => {
    // resolves by the LAST segment, so both the bare and the canonical URL resolve identically
    const l = await resolveListing(['mobile-repairing-tools', 'microscope']);
    expect(l?.kind).toBe('subcategory');
    expect(l?.canonicalPath).toBe('/product-category/mobile-repairing-tools/microscope');
    expect(l?.scatId).toBe(3);
    expect(l?.crumbs.map((c) => c.href)).toEqual([
      '/',
      '/product-category/mobile-repairing-tools',
      '/product-category/mobile-repairing-tools/microscope',
    ]);
    expect(l?.subNav?.activeSlug).toBe('microscope');
    expect(l?.noteWithin).toBeUndefined();
  });

  it('a bare single-segment subcategory URL still resolves and canonicalises to two segments', async () => {
    const l = await resolveListing(['microscope']);
    expect(l?.kind).toBe('subcategory');
    expect(l?.canonicalPath).toBe('/product-category/mobile-repairing-tools/microscope');
  });

  it('sub-subcategory: pins the PARENT subcategory, carries an honest note, never a faked filter', async () => {
    const l = await resolveListing(['mobile-repairing-tools', 'screen-separators', 'realme-lcd-connector']);
    expect(l?.kind).toBe('subsubcategory');
    // pinned to the parent subcategory id (api-app-search has no sscat_id)
    expect(l?.scatId).toBe(7);
    expect(l?.canonicalPath).toBe('/product-category/mobile-repairing-tools/screen-separators/realme-lcd-connector');
    expect(l?.crumbs).toHaveLength(4);
    // rail highlights the parent subcategory (the level actually filtered)
    expect(l?.subNav?.activeSlug).toBe('screen-separators');
    expect(l?.noteWithin).toMatch(/Showing all of LCD Screen Separator Machines/);
  });

  it('unknown slug → null', async () => {
    expect(await resolveListing(['nope-not-real'])).toBeNull();
  });
});

describe('subNav ids + withSubcategoryImages — merge by scat_id, preserve merchandiser order', () => {
  it('subNav carries the category id and each subcategory id (for image matching)', async () => {
    const l = await resolveListing(['mobile-repairing-tools']);
    expect(l?.subNav?.categoryId).toBe(5);
    expect(l?.subNav?.items.map((i) => i.id)).toEqual([7, 3]); // relationship order (not image-endpoint order)
  });

  it('merges images onto items BY ID while keeping the relationship ordering', async () => {
    const l = await resolveListing(['mobile-repairing-tools']);
    const { subNav, hadImages } = await withSubcategoryImages(l!.subNav!);
    expect(hadImages).toBe(true);
    // order unchanged: screen-separators (7) then microscope (3) — NOT the image endpoint's order
    expect(subNav.items.map((i) => i.slug)).toEqual(['screen-separators', 'microscope']);
    expect(subNav.items.find((i) => i.id === 7)?.image).toBe('https://x/cat/s.png');
    expect(subNav.items.find((i) => i.id === 3)?.image).toBe('https://x/cat/m.png');
    // a rail item with no matching image id stays image-less, never borrows another's
    expect(subNav.items.every((i) => i.image === undefined || i.image.startsWith('https://x/cat/'))).toBe(true);
  });

  it('reports hadImages=false (and leaves items image-less) when the endpoint yields nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: { subcategories: [] } }) }) as any));
    const subNav = { categoryName: 'X', categoryId: 5, allHref: '/product-category/x', items: [{ id: 7, name: 'A', slug: 'a', href: '/x/a' }] };
    const res = await withSubcategoryImages(subNav);
    expect(res.hadImages).toBe(false);
    expect(res.subNav.items[0].image).toBeUndefined();
  });
});
