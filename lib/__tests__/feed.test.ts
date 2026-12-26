import { describe, expect, it, vi } from 'vitest';

vi.mock('../search', () => ({ getAllProductsForFeed: vi.fn() }));

import { GET } from '../../app/feed.xml/route';
import { getAllProductsForFeed } from '../search';

const P15 = {
  pro_id: 9642, pro_name: 'JCID P15', pro_url: 'jcid-p15', pro_image: 'https://akinfotools.com/a.jpg',
  pro_actual_price: '45000', pro_discounted_price: 45000, campaign_price: 17998.2, in_stock: true,
};

describe('/feed.xml', () => {
  it('sends the MRP as the price and the running deal as the sale price', async () => {
    vi.mocked(getAllProductsForFeed).mockResolvedValueOnce([P15]);
    const xml = await (await GET()).text();
    expect(xml).toContain('<g:price>45000.00 INR</g:price>');
    expect(xml).toContain('<g:sale_price>17998.20 INR</g:sale_price>');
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
});
