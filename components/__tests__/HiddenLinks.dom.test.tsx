import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('next/image', () => ({ default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} /> }));
const CATS = [['5', 'Tools', 'tools'], ['14', 'Coming Soon', 'comming-soon'], ['8', 'Stencils', 'stencils-ic']];
const BRANDS = [['4', 'Relife', 'relife'], ['20', 'Black Stencil', 'black-stencil'], ['21', 'Mechanic Stencil', 'mechanic-stencil']];
vi.mock('@/lib/catalog', () => ({
  getCategoriesMeta: async () => CATS.map(([cat_id, cat_name, slug]) => ({ cat_id, cat_name, slug })),
  getBrands: async () => BRANDS.map(([brand_id, brand_name, slug]) => ({ brand_id, brand_name, slug })),
  getCategoryNav: async () => CATS.map(([id, name, slug]) => ({ id, name, slug, href: `/product-category/${slug}`, subcategories: [] })),
}));

import CategoriesPage from '@/app/categories/page';
import BrandsPage from '@/app/brands/page';
import { SeoLinks } from '../SeoLinks';

const links = (el: ReactElement | null) => {
  const { container, unmount } = render(el!);
  const out = new Set([...container.querySelectorAll('a')].map((a) => a.getAttribute('href')!.replace('/product-category/', '')));
  unmount();
  return [...out];
};

it('hides only Coming Soon and Black Stencil from the category and brand lists', async () => {
  expect(links(await CategoriesPage())).toEqual(['tools', 'stencils-ic']);
  window.location.hash = '#brands';
  expect(links(await CategoriesPage())).toEqual(expect.arrayContaining(['popular-brands/relife', 'popular-brands/mechanic-stencil']));
  expect(links(await CategoriesPage())).not.toContain('popular-brands/black-stencil');
  window.location.hash = '';
  expect(links(await BrandsPage())).toEqual(['popular-brands/relife', 'popular-brands/mechanic-stencil']);
  expect(links(await SeoLinks())).toEqual(['tools', 'stencils-ic', 'popular-brands/relife', 'popular-brands/mechanic-stencil']);
});
