import { describe, expect, it } from 'vitest';
import { countryOfOrigin, isOriginPlaceholder } from '../origin';
import { toProductDetailView } from '../product-detail';
import type { Product } from '../types';

const product = (o: Partial<Product>): Product =>
  ({ pro_id: 1, pro_name: 'Soldering Iron', pro_url: 'x', pro_image: '', pro_description: '', pro_actual_price: 10, pro_discounted_price: 0, qty: 1, ...o });
const table = (label: string, value: string) =>
  `<table><tbody><tr><td>Brand</td><td>JTX</td></tr><tr>\n<td>${label}</td>\n<td>${value}</td></tr></tbody></table>`;
const view = (o: Partial<Product>) => toProductDetailView({ product: product(o), product_images: [], related_products: [] });

describe('countryOfOrigin', () => {
  it('is China for an ordinary product, whatever else its text says about India', () => {
    expect(countryOfOrigin(product({ pro_description: '<p>Dispatched across India. IMEI: follow your country rules.</p>' }))).toBe('China');
  });

  it.each([30, 31, 1849, 1946, 7862, 11164, 11165, 12844, 13264, 3746, 11419])('says nothing for product %s', (pro_id) => {
    expect(countryOfOrigin(product({ pro_id: String(pro_id) }))).toBeNull();
  });

  it.each([
    ['a table row', table('Country of Origin', 'India')],
    ['a sentence', '<p>Amtech solder paste, made in Japan. A good formula.</p>'],
    ['a line', '<li>Origin:&nbsp;Taiwan</li>'],
  ])('says nothing when the text names another country in %s', (_n, pro_description) => {
    expect(countryOfOrigin(product({ pro_description }))).toBeNull();
  });

  it.each([
    [{ pro_name: 'UnlockTool 12 months License Activate/Renew', scat_id: '55' }, null],
    [{ pro_name: 'Cheetah Tool Pro Activation (3 Months)', scat_id: '0' }, null],
    [{ pro_name: 'Mechanic F009 Battery Activation Detection Board', scat_id: '56' }, 'China'],
    [{ pro_name: 'MECHANIC PRO20 BATTERY CHIP ACTIVATION DETECTION PANEL' }, 'China'],
    [{ pro_name: 'UMT Software Dongle With 1 Year Activation', scat_id: '54' }, 'China'],
    [{ pro_name: 'KARBONN A9 INDIAN TOUCH' }, null],
    [{ pro_name: 'Power cable for SMD, Indian plug' }, 'China'],
  ])('%o → %s', (o, expected) => {
    expect(countryOfOrigin(product(o))).toBe(expected);
  });
});

it.each(['<p>Material: Japanese steel sheet</p>', '<p>Made with Japanese rosin.</p>'])('a material is not an origin: %s', (pro_description) => {
  expect(countryOfOrigin(product({ pro_description }))).toBe('China');
});

describe('placeholder origin rows', () => {
  it.each(['Please verify with seller/manufacturer', 'Not specified', 'Varies by manufacturer', 'N/A', '-'])('%s is a placeholder', (v) => {
    expect(isOriginPlaceholder('Country of Origin:', v)).toBe(true);
  });
  it.each(['India', 'China (varies by manufacturer)', 'Imported'])('%s is kept', (v) => {
    expect(isOriginPlaceholder('Country of Origin', v)).toBe(false);
  });

  it('is dropped beside our row, and nothing else is (product 13127)', () => {
    const v = view({ pro_id: 13127, pro_description: table('Country of Origin', 'Please verify with seller/manufacturer') });
    expect(v.origin).toBe('China');
    expect(v.specs).toEqual([{ label: 'Brand', value: 'JTX' }]);
  });
  it('a real country stays, and we add none of our own (product 2998)', () => {
    const v = view({ pro_id: 2998, pro_description: table('Country of Origin', 'India') });
    expect(v.origin).toBeNull();
    expect(v.specs).toContainEqual({ label: 'Country of Origin', value: 'India' });
  });
  it('stays when we state no country', () => {
    expect(view({ pro_id: 30, pro_description: table('Country of Origin', 'Not specified') }).specs).toHaveLength(2);
  });
});
