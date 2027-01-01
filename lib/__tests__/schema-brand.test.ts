import { describe, expect, it } from 'vitest';
import { MAKERS, schemaBrand } from '../schema-brand';
import { productSchema } from '../seo';

describe('the brand in the hidden page data', () => {
  it('keeps a real brand, whatever the name of the product says', () => {
    expect(schemaBrand('Relife', 'RL-445 Solder Paste')).toBe('Relife');
    expect(schemaBrand('Quick', 'D9 Soldering Tip')).toBe('Quick');
    expect(schemaBrand('Amaoe', 'Mechanic style stencil')).toBe('Amaoe');
  });
  it.each([['2UUL Brand', '2UUL'], ['LiuLon Brand', 'LiuLon'], ['AKT Brands', 'AKT'], ['EGO Brand', 'EGO'], ['Mechanic Stencil', 'Mechanic'], ['Rf4', 'RF4']])(
    'sends %s as %s', (listed, sent) => expect(schemaBrand(listed, 'Any item')).toBe(sent));
  it.each(['', null, undefined, 'Other', 'Combo Offer', 'Refurbished', 'Black Stencil', ' other '])('treats %j as no brand', (listed) => {
    expect(schemaBrand(listed, 'SOPTOP SZM-7060Pro Microscope')).toBe('SOPTOP');
    expect(schemaBrand(listed, 'Cutting Wire 100m')).toBeUndefined();
  });
  it('uses a maker only as the first word, and as a whole word', () => {
    expect(schemaBrand('Other', 'OSS Team W220 station')).toBe('OSS Team');
    expect(schemaBrand('Other', ' "Mechanic-IR12" wire')).toBe('Mechanic');
    expect(schemaBrand('Other', 'Jitongxue blade')).toBe('JTX');
    expect(schemaBrand('Other', 'Tip for Sugon station')).toBeUndefined();
    expect(schemaBrand('Other', 'Egoist lamp')).toBeUndefined();
    expect(schemaBrand('Other', 'Goot2 lamp')).toBeUndefined();
  });
  it('never uses the phone a part is for', () => {
    for (const name of ['Samsung A15 LCD Flex', 'Vivo Y02 OCA Glass', 'Apple iPhone X CPU', 'Realme 10 Pro Main Flex']) {
      expect(schemaBrand('', name)).toBeUndefined();
    }
  });
  it('does not guess for a copy or for two makers', () => {
    expect(schemaBrand('Other', 'Relife RL-445 Flux Paste-Copy')).toBeUndefined();
    expect(schemaBrand('Other', 'Relife duplicate tip')).toBeUndefined();
    expect(schemaBrand('Other', 'Baku replica station')).toBeUndefined();
    expect(schemaBrand('Combo Offer', 'Relife blade + Mechanic wire')).toBeUndefined();
    expect(schemaBrand('Combo Offer', 'Jitongxue JTX blade')).toBe('JTX');
  });
  it('can find every maker in the list', () => {
    for (const [word, sent] of Object.entries(MAKERS)) expect(schemaBrand('', `${word.toUpperCase()} item`)).toBe(sent);
  });
});

describe('product data', () => {
  const data = (o: object, brandName?: string) =>
    productSchema({ pro_id: 1, pro_name: 'SOPTOP SZM-7060Pro', pro_url: 'x', pro_image: '', pro_discounted_price: 98, ...o } as never, { brandName }) as { brand?: unknown };
  it('sends the right brand, and no brand field at all when there is none', () => {
    expect(data({}, 'Other').brand).toEqual({ '@type': 'Brand', name: 'SOPTOP' });
    expect(data({ pro_name: '2UUL DA67' }, '2UUL Brand').brand).toEqual({ '@type': 'Brand', name: '2UUL' });
    expect('brand' in data({ pro_name: 'Cutting Wire' }, 'Combo Offer')).toBe(false);
  });
  it('sends none when the brand lookup failed', () => {
    expect('brand' in data({ brand_id: 14 })).toBe(false);
    expect(data({ brand_id: 0 }).brand).toEqual({ '@type': 'Brand', name: 'SOPTOP' });
  });
});
