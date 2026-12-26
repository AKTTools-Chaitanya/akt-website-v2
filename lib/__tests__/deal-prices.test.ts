import { afterEach, describe, expect, it, vi } from 'vitest';
import { appSearch } from '../app-search';
import { withDealPrices } from '../deal-prices';
import { firstImage, priceView } from '../price';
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

const row = (it: { id: number; price: number; mrp: number | null }) => ({ pro_id: String(it.id), pro_actual_price: String(it.mrp ?? it.price), pro_discounted_price: String(it.price) });
const prices = async () => (await appSearch({ q: 'x' })).hits.map((h) => priceView(h).price);

describe('Bumper Deal prices in search and listings', () => {
  it('shows the deal price and leaves other products alone, with one lookup', async () => {
    const lookups = backend([P15, TSM], () => json({ status: true, data: { products: [DEAL_ROW, row(TSM)] } }));
    const { hits } = await appSearch({ q: 'x' });
    expect(hits.map((h) => priceView(h).price)).toEqual([17998.2, 7698]);
    expect(priceView(hits[0])).toMatchObject({ mrp: 45000, onSale: true, discountPct: 60 });
    expect(lookups).toEqual(['9642,13266']);
  });

  it('finds the deal when the index still holds the regular discounted price', async () => {
    backend([{ ...P15, price: 19998, mrp: 45000 }], () => json({ status: true, data: { products: [DEAL_ROW] } }));
    expect(await prices()).toEqual([17998.2]);
  });

  it('shows the regular price as soon as the deal ends, though the index still holds the MRP', async () => {
    backend([P15], () => json({ status: true, data: { products: [{ ...DEAL_ROW, pro_discounted_price: '19998', campaign_price: undefined }] } }));
    expect(await prices()).toEqual([19998]);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('down'))],
    ['returns an error', () => new Response('', { status: 500 })],
    ['returns no prices', () => json({ status: true, data: { products: [{ pro_id: '9642' }] } })],
  ])('keeps the search results when the lookup %s', async (_name, lookup) => {
    backend([P15, TSM], lookup);
    expect(await prices()).toEqual([45000, 7698]);
  });

  it('stops waiting for a lookup that never answers', async () => {
    vi.useFakeTimers();
    backend([P15], () => new Promise<Response>(() => {}));
    const result = prices();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await result).toEqual([45000]);
    vi.useRealTimers();
  });

  it('replaces the regular price on related products', async () => {
    backend([], () => json({ status: true, data: { products: [DEAL_ROW] } }));
    const related = [{ pro_id: '9642', pro_actual_price: '45000', pro_discounted_price: '19998' }] as Product[];
    expect((await withDealPrices(related)).map((p) => priceView(p).price)).toEqual([17998.2]);
  });

  it('takes the photo from the catalogue, because the index changes unusual spaces in file names', async () => {
    const lookup = (pro_image?: string) => () => json({ status: true, data: { products: [{ ...row(TSM), pro_image }] } });
    backend([{ ...TSM, thumb: 'https://x/LS1 09.jpg' }], lookup('https://x/LS1\u00a009.jpg,https://x/b.jpg'));
    expect(firstImage((await appSearch({ q: 'x' })).hits[0].pro_image)).toBe('https://x/LS1\u00a009.jpg');
    backend([{ ...TSM, thumb: 'https://x/a.jpg' }], lookup());
    expect((await appSearch({ q: 'x' })).hits[0].pro_image).toBe('https://x/a.jpg');
  });
});
