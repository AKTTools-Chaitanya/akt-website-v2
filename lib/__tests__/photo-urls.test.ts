import { expect, it } from 'vitest';
import { allImages, firstImage } from '../price';
import { mediaUrl } from '../media';
import { toProductDetailView } from '../product-detail';
import type { Product } from '../types';

const DIR = 'https://akinfotools.com/assets/upload/products/';

it('a blank photo name (the bare folder) is not a photo', () => {
  expect(firstImage(DIR)).toBe('');
  expect(firstImage(`${DIR}, ${DIR}a.jpg`)).toBe(`${DIR}a.jpg`);
  expect(allImages(`${DIR}a.jpg,${DIR},${DIR}b.jpg`)).toEqual([`${DIR}a.jpg`, `${DIR}b.jpg`]);
  expect(mediaUrl('', DIR)).toBe('');
  expect(mediaUrl(DIR, 'a.jpg')).toBe(`${DIR}a.jpg`);
});

it('the product gallery skips it too', () => {
  const product = { pro_id: 1, pro_name: 'X', pro_url: 'x', pro_image: DIR, pro_description: '', pro_actual_price: 1, pro_discounted_price: 0, qty: 1 } as Product;
  const v = toProductDetailView({ product, product_images: [{ id: 1, pro_id: 1, image_name: DIR }, { id: 2, pro_id: 1, image_name: `${DIR}b.jpg` }], related_products: [] });
  expect(v.gallery).toEqual([`${DIR}b.jpg`]);
});
