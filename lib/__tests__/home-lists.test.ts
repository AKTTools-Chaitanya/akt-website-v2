import { afterEach, expect, it, vi } from 'vitest';
import { BACK_IN_STOCK, HOT_SELLING, getListPage, withFullLists } from '../home-lists';
import type { NormalizedSection } from '../home';
import type { Product } from '../types';

const item = (id: number) => ({ id, name: `P${id}`, slug: `p-${id}`, thumb: 't.jpg', price: 90, mrp: 100, qty: 5, min_order: 1 });
const sec = (key: string, seeAllHref?: string) => ({ renderKey: key, key, kind: 'products', personalised: false, seeAllHref, products: [{ pro_id: 1 } as Product] }) as NormalizedSection;
const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })));
const full = { status: true, data: { has_more: true, items: Array.from({ length: 20 }, (_, i) => item(i + 1)) } };
const sections = [sec('deals', '/collections/deals'), sec('hot_selling_spare', '/collections/best-sellers'), sec('back_in_stock_tools')];
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('fills the Back in Stock row and links each section to its own list', async () => {
  answer(full);
  const [deals, hot, bis] = await withFullLists(sections);
  expect(deals).toBe(sections[0]);
  expect([hot!.seeAllHref, hot!.products!.length]).toEqual(['/collections/hot-selling/spare-parts', 1]);
  expect([bis!.seeAllHref, bis!.products!.length]).toEqual(['/collections/back-in-stock', 20]);
  expect(vi.mocked(fetch).mock.calls.map((c) => String(c[0]).split('/').pop())).toEqual([
    'api-app-home-list?type=hot_selling&group=spare&page=1&limit=20',
    'api-app-home-list?type=back_in_stock&group=tools&page=1&limit=20',
  ]);
});

it.each([
  ['switched off', { status: false, message: 'Not available' }, true],
  ['an error', {}, false],
  ['empty', { status: true, data: { has_more: false, items: [] } }, true],
])('leaves the home page as it was when the list is %s', async (_, body, ok) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  answer(body, ok);
  expect(await withFullLists(sections)).toEqual(sections);
});

it('asks for the page wanted and reports whether there is another', async () => {
  answer(full);
  const p = await getListPage(BACK_IN_STOCK, BACK_IN_STOCK.tabs[1]!, 3);
  expect(p).toMatchObject({ hasMore: true, products: { length: 20 } });
  expect(p!.products[0]).toMatchObject({ pro_id: 1, pro_url: 'p-1', pro_discounted_price: 90 });
  expect(String(vi.mocked(fetch).mock.calls[0]![0])).toContain('group=spare&page=3');
});

it('every tab has its own page under its list', () => {
  for (const l of [BACK_IN_STOCK, HOT_SELLING]) {
    expect(new Set(l.tabs.map((t) => t.path)).size).toBe(l.tabs.length);
    for (const t of l.tabs) expect(t.path.startsWith(l.tabs[0]!.path)).toBe(true);
  }
});
