import { expect, it } from 'vitest';
import type { Product } from '../types';
import { BEST_SELLERS, sectionProducts } from '../collections';

it('best sellers holds every Hot Selling group, each product once', () => {
  const p = (...ids: number[]) => ids.map((pro_id) => ({ pro_id }) as unknown as Product);
  const sections = [{ key: 'deals', products: p(9) }, { key: 'hot_selling_spare', products: p(3, 1) }, { key: 'hot_selling_tools', products: p(1, 2) }, { key: 'hot_selling_stencil', products: p(4) }];
  expect(sectionProducts(BEST_SELLERS.keys, sections).map((x) => x.pro_id)).toEqual([1, 2, 3, 4]);
});
