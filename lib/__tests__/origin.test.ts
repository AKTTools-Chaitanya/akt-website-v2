import { describe, expect, it } from 'vitest';
import { countryOfOrigin, importerText, isOriginPlaceholder } from '../origin';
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

  it.each([[7862, 'India'], [11164, 'India'], [11165, 'India'], [31, 'China'], [1849, 'China']])('product %s is %s, as the team confirmed', (pro_id, country) => {
    expect(countryOfOrigin(product({ pro_id: String(pro_id), pro_name: 'Clean Room Indian' }))).toBe(country);
  });

  it.each([30, 1946, 12844, 13264, 3746, 11419, 3044, 195])('says nothing for product %s', (pro_id) => {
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

describe('when we are not sure, no country', () => {
  it.each(['AKT2600 OCA machine', 'Akt2600 Laminator', 'AKT- V4 BUBBLE REMOVER SET', 'New AKT3100pro+ Machine', 'OCA Machine by AKT'])('AKT product by name: %s', (pro_name) => {
    expect(countryOfOrigin(product({ pro_name }))).toBeNull();
  });
  it('AKT product by brand; other brands and words are not caught', () => {
    expect(countryOfOrigin(product({ brand_id: '1' }))).toBeNull();
    expect(countryOfOrigin(product({ brand_id: '14', pro_name: 'Aktiv Speaker' }))).toBe('China');
  });
  it.each(['100%&nbsp;Indian Production', 'Established Indian brand', 'Indian-made tool', 'A trusted Indian manufacturer'])('text says "%s"', (t) => {
    expect(countryOfOrigin(product({ pro_description: `<li>${t}</li>` }))).toBeNull();
    expect(countryOfOrigin(product({ pro_short_description: t }))).toBeNull();
  });
  it.each(['Made for the Indian market', 'Delivery across India', 'Best price in India', 'Comes with an Indian plug'])('"%s" is not an origin', (t) => {
    expect(countryOfOrigin(product({ pro_description: `<p>${t}</p>` }))).toBe('China');
  });
  it.each([[7862, 'India'], [31, 'China']])('the confirmed answer for %s still wins', (pro_id, country) => {
    expect(countryOfOrigin(product({ pro_id, brand_id: 1, pro_name: 'AKT item', pro_description: '<p>Indian production, made in Japan</p>' }))).toBe(country);
  });
});

describe('importerText', () => {
  const filled = { name: 'Example Importer', address: '1 Example Road, Delhi' };
  it('shows the filled-in details on an imported product', () => {
    expect(importerText(product({}), filled)).toBe('Example Importer, 1 Example Road, Delhi');
  });
  it.each([30, 31, 1849, 1946, 7862, 11164, 11165])('never shows on %s, which AKT buys locally', (pro_id) => {
    expect(importerText(product({ pro_id: String(pro_id) }), filled)).toBeNull();
  });
  it('shows nothing while a detail is empty, or when we state no country', () => {
    expect(importerText(product({}), { ...filled, address: '' })).toBeNull();
    expect(importerText(product({ pro_id: 12844 }), filled)).toBeNull();
  });
});

describe('placeholder origin rows', () => {
  it.each(['Please verify with seller/manufacturer', 'Not specified', 'Varies by manufacturer', 'N/A', '-', 'Not confirmed', 'Not provided', 'Not verified', 'Refer to product packaging', 'Check product packaging'])('%s is a placeholder', (v) => {
    expect(isOriginPlaceholder('Country of Origin:', v)).toBe(true);
  });
  it.each(['India', 'China (varies by manufacturer)', 'Imported', 'India (not verified)', 'Japan, refer to product packaging'])('%s is kept', (v) => {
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
