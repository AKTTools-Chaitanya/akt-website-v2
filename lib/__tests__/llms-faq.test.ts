import { describe, expect, it, vi } from 'vitest';

vi.mock('../catalog', () => ({
  getCategoryNav: vi.fn(async () => [{ name: 'Software ', href: '/product-category/software', subcategories: [{ name: 'Software Box', href: '/product-category/software/box' }] }]),
  getBrands: vi.fn(async () => [{ brand_name: 'Relife', slug: 'relife' }, { brand_name: 'Other', slug: 'other' }]),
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
    for (const f of faqs) expect(text).toContain(f.answer);
  });

  it('still answers when the catalogue is down', async () => {
    vi.mocked(getCategoryNav).mockRejectedValueOnce(new Error('down'));
    vi.mocked(getBrands).mockRejectedValueOnce(new Error('down'));
    const text = await (await GET()).text();
    expect(text).not.toContain('## Categories');
    expect(text).toContain('## Questions and answers');
  });
});

it('FAQ states the current returns rule and none of the old site claims', () => {
  const all = JSON.stringify(faqs);
  expect(all).toContain('within 24 hours of delivery');
  expect(all).toContain('within 3 days of reporting');
  expect(all).not.toMatch(/covid|instamojo|paytm|5 to 7 working days/i);
});
