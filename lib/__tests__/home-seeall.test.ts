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
});
