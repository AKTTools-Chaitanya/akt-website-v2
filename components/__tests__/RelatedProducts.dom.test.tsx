import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { relatedProducts } from '@/lib/related';
import type { Product } from '@/lib/types';
import { ProductCard } from '../ProductCard';

vi.mock('../QuickAdd', () => ({ QuickAdd: ({ disabled }: { disabled?: boolean }) => <span>{disabled ? 'Out of stock' : 'Add'}</span> }));
vi.mock('../WishlistButton', () => ({ WishlistButton: () => null }));
afterEach(cleanup);

const item = (pro_id: number | string, o: Partial<Product> = {}) =>
  ({ pro_id, pro_name: `Item ${pro_id}`, pro_url: `item-${pro_id}`, pro_image: '', pro_description: '', pro_actual_price: '100', pro_discounted_price: '0', qty: '9', min_order: '1', ...o }) as Product;
const ids = (list: Product[] | null | undefined, current: number | string = 999) => relatedProducts(list, current).map((p) => Number(p.pro_id));

describe('related products', () => {
  it('leaves out sold-out items and fills up from the rest of the list', () => {
    expect(ids([item(10, { qty: '0' }), item(9), item(8, { qty: '-2' }), item(7), item(6), item(5), item(4)])).toEqual([9, 7, 6, 5, 4]);
  });
  it('leaves out stock below the minimum order', () => {
    expect(ids([item(3, { qty: '4', min_order: '5' }), item(2, { qty: '5', min_order: '5' })])).toEqual([2]);
  });
  it('leaves out the product of the page, as text or number', () => {
    expect(ids([item('3'), item(2)], 3)).toEqual([2]);
    expect(ids([item(3), item(2)], '3')).toEqual([2]);
  });
  it('shows five at most, in the order of the shop', () => {
    expect(ids([9, 8, 7, 6, 5, 4, 3].map((n) => item(n)))).toEqual([9, 8, 7, 6, 5]);
  });
  it('is empty when nothing can be bought, or the list is missing', () => {
    expect(ids([item(1, { qty: '0' }), item(2, { qty: null as never })])).toEqual([]);
    expect(ids([])).toEqual([]);
    expect(ids(undefined)).toEqual([]);
    expect(ids(null)).toEqual([]);
  });
  it('keeps exactly the items whose card can be added, whatever the stock message says', () => {
    const list = [
      item(1, { stock_message: 'Coming Soon' }), item(2, { stock_message: 'Coming Soon', qty: '0' }),
      item(3, { stock_message: 'Out of stock' }), item(4, { qty: '1', min_order: '2' }), item(5),
    ];
    const addable = list.filter((p) => {
      render(<ProductCard p={p} />);
      const ok = !!screen.queryByText('Add') && !screen.queryByText(/sold out|out of stock/i);
      cleanup();
      return ok;
    });
    expect(ids(list)).toEqual(addable.map((p) => p.pro_id));
    expect(ids(list)).toEqual([1, 3, 5]);
  });
});
