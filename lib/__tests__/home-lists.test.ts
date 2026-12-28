import { afterEach, expect, it, vi } from 'vitest';
import { LISTS, getListPage, withFullLists } from '../home-lists';
import type { NormalizedSection } from '../home';
import type { Product } from '../types';

const row = (id: number) => ({ pro_id: id, pro_name: `P${id}`, pro_url: `p-${id}`, pro_image: 'https://x.test/a.jpg,https://x.test/b.jpg', pro_actual_price: '100', pro_discounted_price: '90', qty: 5, min_order: 1, jump_value: 5, tags: 'long '.repeat(300) });
const sec = (key: string, seeAllHref?: string) => ({ renderKey: key, key, kind: 'products', personalised: false, seeAllHref, products: [{ pro_id: 1 } as Product] }) as NormalizedSection;
const calls = () => vi.mocked(fetch).mock.calls.map((c) => String((c[1] as RequestInit).body));
/** A server that answers each request with its own list, `total` products long. */
const serve = (total: number, change: (r: Record<string, unknown>) => unknown = (r) => r) =>
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
    const q = new URLSearchParams(String(init.body));
    const from = (Number(q.get('page')) - 1) * 20;
    const products = Array.from({ length: Math.max(0, Math.min(20, total - from)) }, (_x, i) => row(from + i + 1));
    return { ok: true, status: 200, json: async () => change({ status: true, list: q.get('type'), data: { products }, pagination: { total_records: total } }) };
  }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('each home rail opens its own list and shows its first 20 products; Deals stays as sent', async () => {
  serve(200);
  const keys = ['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil', 'back_in_stock_tools', 'back_in_stock_spare', 'latest_products', 'deals'];
  const out = await withFullLists(keys.map((k) => sec(k, '/as-sent')));
  expect(out.map((s) => [s.seeAllHref, s.products!.length])).toEqual([
    ['/collections/hot-selling', 20],
    ['/collections/hot-selling/spare-parts', 20],
    ['/collections/hot-selling/stencil-ic', 20],
    ['/collections/back-in-stock', 20],
    ['/collections/back-in-stock/spare-parts', 20],
    ['/collections/new-arrivals', 20],
    ['/as-sent', 1],
  ]);
  expect(calls()).toEqual([
    'type=hot_selling&group=tools&page=1&limit=20&fields=index',
    'type=hot_selling&group=spare&page=1&limit=20&fields=index',
    'type=hot_selling&group=stencil&page=1&limit=20&fields=index',
    'type=back_in_stock&group=tools&page=1&limit=20&fields=index',
    'type=back_in_stock&group=spare&page=1&limit=20&fields=index',
    'type=new-arrivals&page=1&limit=20&fields=index',
  ]);
});

it.each([
  ['the whole catalogue (lists switched off)', (r: Record<string, unknown>) => ({ ...r, list: undefined })],
  ['another list', (r: Record<string, unknown>) => ({ ...r, list: 'deals' })],
  ['no records', () => ({ status: false, message: 'Records not found.' })],
])('leaves the home page as it was when the server answers with %s', async (_, change) => {
  serve(8000, change);
  const sections = [sec('hot_selling_tools'), sec('back_in_stock_tools'), sec('latest_products', '/collections/new-arrivals')];
  expect(await withFullLists(sections)).toEqual(sections);
});

it('leaves the home page as it was when the server is down', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
  const sections = [sec('hot_selling_tools')];
  expect(await withFullLists(sections)).toEqual(sections);
});

it('the total shown is exactly what a customer can page through, each product once', async () => {
  serve(47);
  for (const list of Object.values(LISTS)) for (const tab of list.tabs) {
    const first = (await getListPage(list, tab))!;
    const ids: unknown[] = [];
    for (let p = 1; p <= first.totalPages; p++) ids.push(...(await getListPage(list, tab, p))!.products.map((x) => x.pro_id));
    expect([first.total, first.totalPages, ids.length, new Set(ids).size]).toEqual([47, 3, 47, 47]);
  }
});

it('sends a card only what it needs, with a running deal price', async () => {
  serve(1, (r) => ({ ...r, data: { products: [{ ...row(1), campaign_price: 70 }] } }));
  const { products } = (await getListPage(LISTS.deals!, LISTS.deals!.tabs[0]!))!;
  expect(products[0]).toMatchObject({ pro_url: 'p-1', pro_image: 'https://x.test/a.jpg', campaign_price: 70, jump: 5 });
  expect(products[0]).not.toHaveProperty('tags');
});

it('every tab has its own page under its list', () => {
  const paths = Object.entries(LISTS).flatMap(([slug, l]) => l.tabs.map((t) => { expect(t.path.startsWith(`/collections/${slug}`)).toBe(true); return t.path; }));
  expect(new Set(paths).size).toBe(paths.length);
});

it('tells "no such page" (null) from "no answer" (undefined)', async () => {
  const [list, tab] = [LISTS.deals!, LISTS.deals!.tabs[0]!];
  serve(8000, () => ({ status: false, message: 'Records not found.' }));
  expect(await getListPage(list, tab, 99)).toBeNull();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
  expect(await getListPage(list, tab, 2)).toBeUndefined();
});
