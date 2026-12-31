import { describe, expect, it, vi } from 'vitest';

vi.mock('../catalog', () => ({
  getCategoryNav: vi.fn(async () => [{ name: 'Software ', href: '/product-category/software', subcategories: [{ name: 'Software Box', href: '/product-category/software/box' }] }, { name: 'Coming Soon', href: '/product-category/comming-soon', subcategories: [] }]),
  getBrands: vi.fn(async () => [{ brand_name: 'Relife', slug: 'relife' }, { brand_name: 'Other', slug: 'other' }, { brand_name: 'Black Stencil', slug: 'black-stencil' }]),
}));

import { GET } from '../../app/llms.txt/route';
import { getBrands, getCategoryNav } from '../catalog';
import { bench } from '../config';
import { faqs } from '../faq';
import { deliveryPromise, storeHours } from '../legal';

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
  expect(deliveryPromise.sentence).toBe('Delivery in 3 to 8 working days, excluding major public holidays.');
  expect(deliveryPromise.fromOrder).toBe('Delivery in 3 to 8 working days from your order, excluding major public holidays.');
  expect(all).toContain(`${deliveryPromise.fromOrder} In Delhi, faster delivery with Borzo may be available at checkout.`);
  expect(all).toContain('within 24 hours of delivery');
  expect(all).toContain('within 3 days of reporting');
  expect(all).toContain('5 to 10 working days after it reaches our warehouse');
  expect(all).toContain('If we cancel your order, you get the full amount back');
  expect(all).not.toMatch(/covid|instamojo|paytm|5 to 7 working days/i);
});

it('shipping days and store hours are the ones the owner confirmed on 28 Dec 2026', () => {
  expect(JSON.stringify(faqs)).toContain('Working days are Tuesday to Sunday.');
  expect(bench.dispatchDays).toEqual(['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  expect(storeHours).toBe('Tuesday to Sunday, 10 AM to 8 PM');
  expect(faqs.find((f) => f.question === 'How can I contact you?')!.answer).toContain(`${storeHours}.`);
  expect(JSON.stringify(faqs)).not.toMatch(/Saturday|7 PM/);
});
