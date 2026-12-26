import { afterEach, describe, expect, it, vi } from 'vitest';
import { appSearch } from '../app-search';
import { withDealPrices } from '../deal-prices';
import { priceView } from '../price';
import type { Product } from '../types';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
// Rows as api-app-search and api-products (type=ids) sent them on 26 Dec 2026.
const P15 = { id: 9642, name: 'JCID P15', slug: 'jcid-p15', thumb: 'a.jpg', price: 45000, mrp: null, qty: 2 };
const TSM = { id: 13266, name: 'TSM-Pro', slug: 'tsm-pro', thumb: 'b.jpg', price: 7698, mrp: 16000, qty: 5 };
const DEAL_ROW = { pro_id: '9642', pro_actual_price: '45000', pro_discounted_price: 45000, campaign_price: 17998.2 };

function backend(items: unknown[], lookup: () => Response | Promise<Response>) {
  const lookups: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes('api-app-search')) return json({ status: true, data: { items, total: items.length } });
    lookups.push(new URLSearchParams(String(init?.body)).get('ids') ?? '');
    return lookup();
  }));
  return lookups;
}
afterEach(() => vi.unstubAllGlobals());

describe('Bumper Deal prices in search and listings', () => {
  it('shows the deal price, looking up only products that arrive without a discount', async () => {
    const lookups = backend([P15, TSM], () => json({ status: true, data: { products: [DEAL_ROW] } }));
    const { hits } = await appSearch({ q: 'x' });
    expect(hits.map((h) => priceView(h).price)).toEqual([17998.2, 7698]);
    expect(priceView(hits[0])).toMatchObject({ mrp: 45000, onSale: true, discountPct: 60 });
    expect(lookups).toEqual(['9642']);
  });

  it('makes no lookup when every product already has a discount', async () => {
    const lookups = backend([TSM], () => json({ status: false }));
    await appSearch({ q: 'x' });
    expect(lookups).toEqual([]);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('down'))],
    ['returns an error', () => new Response('', { status: 500 })],
    ['finds no running deal', () => json({ status: true, data: { products: [{ ...DEAL_ROW, campaign_price: undefined }] } })],
  ])('keeps the search results when the lookup %s', async (_name, lookup) => {
    backend([P15, TSM], lookup);
    expect((await appSearch({ q: 'x' })).hits.map((h) => priceView(h).price)).toEqual([45000, 7698]);
  });

  it('replaces the regular price on related products, which arrive with a discount', async () => {
    backend([], () => json({ status: true, data: { products: [DEAL_ROW] } }));
    const related = [{ pro_id: '9642', pro_actual_price: '45000', pro_discounted_price: '19998' }] as Product[];
    expect((await withDealPrices(related)).map((p) => priceView(p).price)).toEqual([17998.2]);
  });
});
