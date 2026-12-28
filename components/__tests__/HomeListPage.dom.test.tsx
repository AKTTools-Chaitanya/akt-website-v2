import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Product } from '@/lib/types';

const { getListPage, getHomeView } = vi.hoisted(() => ({ getListPage: vi.fn(), getHomeView: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404'); } }));
vi.mock('@/lib/home-lists', async (real) => ({ ...(await real<object>()), getListPage }));
vi.mock('@/lib/home', () => ({ getHomeView }));
vi.mock('../ProductCard', () => ({ ProductCard: ({ p, listName }: { p: Product; listName?: string }) => <div data-testid="card" data-list={listName}>{p.pro_name}</div> }));
import { HomeListPage, listMetadata } from '../HomeListPage';

const products = (n: number) => Array.from({ length: n }, (_, i) => ({ pro_id: i, pro_name: `P${i}`, pro_url: `p${i}` }) as unknown as Product);
const at = (slug: string, tab?: string, page?: string) => ({ params: { slug, tab }, searchParams: { page } });
const show = async (...a: Parameters<typeof at>) => render(await HomeListPage(at(...a)));

it.each([
  ['hot-selling', undefined, 'Hot Selling: Tools', 'tools'],
  ['hot-selling', 'spare-parts', 'Hot Selling: Spare Parts', 'spare'],
  ['hot-selling', 'stencil-ic', 'Hot Selling: Stencil & IC', 'stencil'],
  ['back-in-stock', undefined, 'Back in Stock: Tools', 'tools'],
  ['back-in-stock', 'spare-parts', 'Back in Stock: Spare Parts', 'spare'],
  ['new-arrivals', undefined, 'New Arrivals', undefined],
  ['deals', undefined, "Today's Deals", undefined],
])('/collections/%s %s shows "%s", its own products and the total', async (slug, tab, title, group) => {
  getListPage.mockReset().mockResolvedValue({ products: products(20), total: 200, totalPages: 10 });
  await show(slug, tab, '2');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
  expect(getListPage.mock.calls[0]![1].group).toBe(group);
  expect(getListPage.mock.calls[0]![2]).toBe(2);
  expect(screen.getByText('200 products')).toBeInTheDocument();
  expect(screen.getAllByTestId('card')).toHaveLength(20);
  expect(screen.getByRole('link', { name: 'Next →' }).getAttribute('href')).toBe(`/collections/${slug}${tab ? `/${tab}` : ''}?page=3`);
  expect(listMetadata(at(slug, tab, '2'))).toMatchObject({ title, robots: { index: false } });
});

it('without the list, page 1 shows the home products and claims no total', async () => {
  getListPage.mockReset().mockResolvedValue(null);
  getHomeView.mockResolvedValue({ sections: [{ key: 'back_in_stock_tools', products: products(8) }, { key: 'deals', products: products(3) }] });
  await show('back-in-stock');
  expect(screen.getAllByTestId('card')).toHaveLength(8);
  expect(screen.queryByText(/\d products/)).toBeNull();
  expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
});

it('unknown lists, tabs and pages past the end are "not found"', async () => {
  getListPage.mockReset().mockImplementation(async (_l, _t, page = 1) => (page > 3 ? null : { products: products(20), total: 60, totalPages: 3 }));
  await expect(HomeListPage(at('nope'))).rejects.toThrow('404');
  await expect(HomeListPage(at('toString'))).rejects.toThrow('404');
  await expect(HomeListPage(at('hot-selling', 'tools'))).rejects.toThrow('404');
  await expect(HomeListPage(at('hot-selling', undefined, '4'))).rejects.toThrow('404');
});

it('when the list server does not answer, a later page asks once and does not wait a second time', async () => {
  getListPage.mockReset().mockResolvedValue(undefined);
  await show('hot-selling', undefined, '2');
  expect(getListPage).toHaveBeenCalledTimes(1);
  expect(screen.getByText('This list is being refreshed. Please try again shortly.')).toBeInTheDocument();
});
