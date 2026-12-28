import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Product } from '@/lib/types';

vi.mock('../ProductCard', () => ({ ProductCard: ({ p, listName }: { p: Product; listName?: string }) => <div data-testid="card" data-list={listName}>{p.pro_name}</div> }));
import { BackInStockTabs, HotSellingRail } from '../TabbedProducts';

const list = (name: string, n: number) => Array.from({ length: n }, (_, i) => ({ pro_id: `${name}${i}`, pro_name: `${name} ${i}` }) as unknown as Product);

it('shows every product sent, slides with the arrows, and a new tab opens at its start', () => {
  render(<BackInStockTabs tabs={[{ key: 'a', label: 'Tools', products: list('Tool', 20) }, { key: 'b', label: 'Spare Parts', products: list('Part', 5) }]} />);
  expect(screen.getAllByTestId('card')).toHaveLength(20);
  expect(screen.queryByRole('link', { name: /See all/ })).toBeNull();

  const row = screen.getByTestId('back-in-stock-row');
  Object.defineProperties(row, { clientWidth: { value: 500 }, scrollWidth: { value: 1500 } });
  row.scrollBy = vi.fn() as unknown as typeof row.scrollBy;
  fireEvent.scroll(row);
  const prev = screen.getByRole('button', { name: 'Previous products' });
  expect(prev).toHaveAttribute('aria-disabled', 'true');
  expect(prev).toBeEnabled(); // keeps keyboard focus at the end of the row
  fireEvent.click(prev);
  expect(row.scrollBy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'More products' }));
  expect(row.scrollBy).toHaveBeenCalledWith({ left: 400, behavior: 'smooth' });
  row.scrollLeft = 1000;

  fireEvent.click(screen.getByRole('tab', { name: 'Spare Parts' }));
  expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual(['Part 0', 'Part 1', 'Part 2', 'Part 3', 'Part 4']);
  expect(screen.getByTestId('back-in-stock-row').scrollLeft).toBe(0);
});

it('tells analytics which list a card is in', () => {
  const tabs = [{ key: 'a', label: 'Tools', products: list('Tool', 1) }];
  render(<><BackInStockTabs tabs={tabs} /><HotSellingRail tabs={tabs} /></>);
  expect(screen.getAllByTestId('card').map((c) => c.dataset.list)).toEqual(['Back in Stock', 'Hot Selling']);
});
