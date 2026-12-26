import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { feedMock } = vi.hoisted(() => ({ feedMock: vi.fn() }));
vi.mock('../search', () => ({ getAllProductsForFeed: feedMock }));

import { getAllProductsForFeed } from '../search';

// The route keeps its last good feed in memory, so every test starts with a fresh copy of it.
let GET: () => Promise<Response>;
beforeEach(async () => {
  vi.resetModules();
  vi.mocked(getAllProductsForFeed).mockReset();
  ({ GET } = await import('../../app/feed.xml/route'));
});
afterEach(() => vi.useRealTimers());

const P15 = {
  pro_id: 9642, pro_name: 'JCID P15', pro_url: 'jcid-p15', pro_image: 'https://akinfotools.com/a.jpg',
  pro_actual_price: '45000', pro_discounted_price: 45000, campaign_price: 17998.2, qty: 3, min_order: 1,
};

describe('/feed.xml', () => {
  it('sends the MRP as the price and the running deal as the sale price', async () => {
    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([P15]);
    const xml = await (await GET()).text();
    expect(xml).toContain('<g:price>45000.00 INR</g:price>');
    expect(xml).toContain('<g:sale_price>17998.20 INR</g:sale_price>');
  });

  it('says out of stock when less is left than the minimum order', async () => {
    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([P15, { ...P15, pro_id: 2505, qty: 1, min_order: 2 }]);
    const xml = await (await GET()).text();
    expect(xml.match(/<g:availability>\w+/g)).toEqual(['<g:availability>in_stock', '<g:availability>out_of_stock']);
  });

  it.each([
    ['fails', () => vi.mocked(getAllProductsForFeed).mockRejectedValueOnce(new Error('down'))],
    ['is empty', () => vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([])],
  ])('answers 503, never an empty feed, when the search index %s', async (_name, breakIt) => {
    breakIt();
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBeNull();
  });

  it('builds once an hour, and keeps the last good feed through an outage', async () => {
    vi.useFakeTimers();
    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([P15]);
    const first = await (await GET()).text();
    expect(await (await GET()).text()).toBe(first);
    expect(getAllProductsForFeed).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60 * 60 * 1000);
    vi.mocked(getAllProductsForFeed).mockRejectedValueOnce(new Error('down'));
    const during = await GET();
    expect(during.status).toBe(200);
    expect(await during.text()).toBe(first);
    expect(during.headers.get('cache-control')).toContain('max-age=300,');

    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([{ ...P15, pro_name: 'New name' }]);
    expect(await (await GET()).text()).toContain('New name');
  });

  it('stops sending the last good feed once it is a day old', async () => {
    vi.useFakeTimers();
    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([P15]);
    await GET();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    vi.mocked(getAllProductsForFeed).mockRejectedValueOnce(new Error('down'));
    expect((await GET()).status).toBe(503);
  });

  it('builds once for requests that arrive together', async () => {
    vi.mocked(getAllProductsForFeed).mockResolvedValue([P15]);
    const all = await Promise.all([GET(), GET(), GET()]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(getAllProductsForFeed).toHaveBeenCalledTimes(1);
  });
});
