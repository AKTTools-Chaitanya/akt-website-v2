import { describe, expect, it, vi } from 'vitest';

vi.mock('../catalog', () => ({
  getCategoryNav: vi.fn(async () => [{ name: 'Software ', href: '/product-category/software', subcategories: [{ name: 'Software Box', href: '/product-category/software/box' }] }, { name: 'Coming Soon', href: '/product-category/comming-soon', subcategories: [] }]),
  getBrands: vi.fn(async () => [{ brand_name: 'Relife', slug: 'relife' }, { brand_name: 'Other', slug: 'other' }, { brand_name: 'Black Stencil', slug: 'black-stencil' }]),
}));

import { GET } from '../../app/llms.txt/route';
import { getBrands, getCategoryNav } from '../catalog';
import { faqs } from '../faq';

describe('/llms.txt', () => {
  it('lists live categories, brands and every FAQ answer with absolute links', async () => {
    const res = await GET();
    const text = await res.text();
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(text).toMatch(/- \[Software\]\(https:\/\/\S+\/product-category\/software\)\n {2}- \[Software Box\]/);
    expect(text).toMatch(/\[Relife\]\(https:\/\/\S+popular-brands\/relife\)/);
    expect(text).not.toContain('[Other]');
    expect(text).not.toMatch(/comming-soon|black-stencil/);
    for (const f of faqs) expect(text).toContain(f.answer);
  });

  // lib/catalog answers an outage with empty lists, not an error.
  it.each([
    ['categories', () => vi.mocked(getCategoryNav).mockResolvedValueOnce([])],
    ['brands', () => vi.mocked(getBrands).mockResolvedValueOnce([])],
    ['anything', () => vi.mocked(getBrands).mockRejectedValueOnce(new Error('down'))],
  ])('answers 503 when the backend gives no %s', async (_name, breakIt) => {
    breakIt();
    expect((await GET()).status).toBe(503);
  });
});

it('FAQ states the current returns rule and none of the old site claims', () => {
  const all = JSON.stringify(faqs);
  expect(all).toContain('within 24 hours of delivery');
  expect(all).toContain('within 3 days of reporting');
  expect(all).toContain('5 to 10 working days after it reaches our warehouse');
  expect(all).toContain('If we cancel your order, you get the full amount back');
  expect(all).not.toMatch(/covid|instamojo|paytm|5 to 7 working days/i);
});
