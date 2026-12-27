import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { NormalizedSection } from '@/lib/home';
import type { Product } from '@/lib/types';

vi.mock('next/image', () => ({ default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} /> }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('../ProductCard', () => ({ ProductCard: ({ p }: { p: Product }) => <div>{p.pro_name}</div> }));
vi.mock('../BuyAgain', () => ({ BuyAgain: () => null }));

import { HomeSections } from '../HomeSections';
import { Footer } from '../Footer';
import { HomeIntro } from '../HomeIntro';
import { CategoriesBrowse } from '../CategoriesBrowse';

const section = (key: string, o: Partial<NormalizedSection>): NormalizedSection => ({ renderKey: key, key, kind: 'products', personalised: false, ...o });
const products = [{ pro_id: 1, pro_name: 'Iron' } as Product];
const hrefs = (name: RegExp) => screen.queryAllByRole('link', { name }).map((a) => a.getAttribute('href'));

it('every brands link opens /brands', () => {
  render(<><HomeSections sections={[section('brands', { kind: 'brands', brands: [{ brand_id: 1, brand_name: 'Sunshine', slug: 'sunshine' }], seeAllHref: '/search?q=Popular%20Brands' })]} /><Footer /><HomeIntro /></>);
  expect(hrefs(/^See all/)).toEqual(['/brands']);
  expect(hrefs(/^Brands$/)).toEqual(['/brands']);
  expect(hrefs(/^All brands$/)).toEqual(['/brands']);
  expect(hrefs(/^Repair guide$/)).toEqual(['https://akinfotools.com/blog']);
});

it('every Hot Selling tab opens Best Sellers', () => {
  render(<HomeSections sections={[section('hot_selling_tools', { products }), section('hot_selling_spare', { products })]} />);
  for (const tab of ['Tools', 'Spare Parts', 'Stencil & IC']) {
    fireEvent.click(screen.getByText(tab));
    expect(hrefs(/^See all/)).toEqual(['/collections/best-sellers']);
  }
});

it('Back in Stock shows no See all without a list page', () => {
  render(<HomeSections sections={[section('back_in_stock_tools', { products })]} />);
  expect(screen.getByText('Back in Stock')).toBeInTheDocument();
  expect(hrefs(/^See all/)).toEqual([]);
});

it('an old /categories#brands link opens the Brands tab', () => {
  window.location.hash = '#brands';
  render(<CategoriesBrowse categories={[]} brands={[]} />);
  expect(screen.getByRole('tab', { name: 'brands' })).toHaveAttribute('aria-selected', 'true');
  window.location.hash = '';
});
