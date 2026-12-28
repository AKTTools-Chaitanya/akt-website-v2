import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// home.ts imports { config, categoryUrl, brandUrl, searchUrl } from './config'.
vi.mock('../config', () => ({
  config: { apiBase: 'https://test.local' },
  categoryUrl: (s: string) => `/product-category/${s}`,
  brandUrl: (s: string) => `/product-category/popular-brands/${s}`,
  searchUrl: (q: string) => `/search?q=${encodeURIComponent(q)}`,
}));

import { getHomeView } from '../home';

function stubHome(sections: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('api-app-home')) {
        return { ok: true, status: 200, json: async () => ({ status: true, data: { sections } }) } as Response;
      }
      // api-categories-relationship (slug maps) — empty is fine for this test.
      return { ok: true, status: 200, json: async () => ({ data: { categories: [] } }) } as Response;
    }),
  );
}

beforeEach(() => {
  stubHome([
    { key: 'latest_products', title: 'New', see_all: { type: 'new-arrivals' }, items: [{ id: 1, name: 'A', slug: 'a', price: 10 }] },
    { key: 'deals', title: 'Deals', see_all: { type: 'deals' }, items: [{ id: 2, name: 'B', slug: 'b', price: 5 }] },
    { key: 'hot_selling_tools', title: 'Hot', see_all: { type: 'discount' }, items: [{ id: 3, name: 'C', slug: 'c', price: 7 }] },
  ]);
});
afterEach(() => vi.unstubAllGlobals());

describe('getHomeView see-all hrefs (ED-1)', () => {
  it('routes new-arrivals / deals / discount intents to the curated collection pages, not empty /search', async () => {
    const view = await getHomeView();
    const bykey = Object.fromEntries(view.sections.map((s) => [s.key, s.seeAllHref]));
    expect(bykey['latest_products']).toBe('/collections/new-arrivals');
    expect(bykey['deals']).toBe('/collections/deals');
    expect(bykey['hot_selling_tools']).toBe('/collections/deals'); // 'discount' intent → deals collection
    // None of the see-all links point at the dead empty-query search.
    for (const href of Object.values(bykey)) expect(href).not.toMatch(/\/search\?sort=/);
  });

  it('never searches for a section\'s own title (the exact sections of the live home page)', async () => {
    const item = { id: 1, name: 'A', slug: 'a', price: 10 };
    const sec = (key: string, title: string, see_all: unknown) => ({ key, title, see_all, items: [item] });
    stubHome([
      sec('hot_selling_tools', 'Hot Selling - Tools', { type: 'hot_selling', id: 0, group: 'tools' }),
      sec('hot_selling_spare', 'Hot Selling - Spare Parts', { type: 'hot_selling', id: 0, group: 'spare' }),
      sec('hot_selling_stencil', 'Hot Selling - Stencil & IC', { type: 'hot_selling', id: 0, group: 'stencil' }),
      sec('back_in_stock_tools', 'Back in stock - Tools', { type: 'back_in_stock', id: 0, group: 'tools' }),
      sec('back_in_stock_spare', 'Back in stock - Spare parts', { type: 'back_in_stock', id: 0, group: 'spare' }),
      sec('products_by_category', 'Tools', { type: 'category', id: 5 }), // category list unavailable here
      sec('something_new', 'A future section', { type: 'not_known_yet', id: 0 }),
    ]);
    const hrefs = (await getHomeView()).sections.map((s) => [s.key, s.seeAllHref]);
    expect(hrefs).toEqual([
      ['hot_selling_tools', '/collections/best-sellers'],
      ['hot_selling_spare', '/collections/best-sellers'],
      ['hot_selling_stencil', '/collections/best-sellers'],
      ['back_in_stock_tools', undefined],
      ['back_in_stock_spare', undefined],
      ['products_by_category', undefined],
      ['something_new', undefined],
    ]);
  });

  it('a banner or notice with an unknown or missing target has no link', async () => {
    const targets = [{ type: 'category', id: 999 }, { type: 'subcategory', id: 999 }, { type: 'brand' }, { type: 'not_known_yet' }];
    for (const target of targets) {
      stubHome([
        { key: 'hero', items: [{ id: 1, title: 'Winter sale', image: 'a.jpg', target }] },
        { key: 'announcement', items: [{ text: 'Closed on Sunday', target }] },
      ]);
      const view = await getHomeView();
      expect(view.hero).toMatchObject({ title: 'Winter sale', href: undefined });
      expect(view.sections[0]!.announcement).toMatchObject({ text: 'Closed on Sunday', href: undefined });
    }
  });
});
