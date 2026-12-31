import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { NormalizedSection } from '@/lib/home';
import type { Product } from '@/lib/types';

vi.mock('next/image', () => ({ default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} /> }));
const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace }) }));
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
  render(<><HomeSections sections={[section('brands', { kind: 'brands', brands: [{ brand_id: 1, brand_name: 'Sunshine', slug: 'sunshine' }], seeAllHref: '/search?q=Popular%20Brands' })]} /><Footer year={2026} /><HomeIntro /></>);
  expect(hrefs(/^See all/)).toEqual(['/brands']);
  expect(hrefs(/^Brands$/)).toEqual(['/brands']);
  expect(hrefs(/^All brands$/)).toEqual(['/brands']);
  expect(hrefs(/^Repair guide$/)).toEqual(['/blog']);
});

it('no Hot Selling tab opens Best Sellers, even when its full list is unavailable', () => {
  render(<HomeSections sections={[section('hot_selling_tools', { products }), section('hot_selling_spare', { products })]} />);
  for (const tab of ['Tools', 'Spare Parts', 'Stencil & IC']) {
    fireEvent.click(screen.getByText(tab));
    expect(hrefs(/^See all/)).toEqual([]);
  }
});

it('See all follows the tab when the full lists are available', () => {
  render(<HomeSections sections={[section('hot_selling_tools', { products, seeAllHref: '/collections/hot-selling' }), section('hot_selling_spare', { products, seeAllHref: '/collections/hot-selling/spare-parts' })]} />);
  expect(hrefs(/^See all/)).toEqual(['/collections/hot-selling']);
  fireEvent.click(screen.getByText('Spare Parts'));
  expect(hrefs(/^See all/)).toEqual(['/collections/hot-selling/spare-parts']);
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
  expect(replace).not.toHaveBeenCalled();

  vi.stubGlobal('matchMedia', () => ({ matches: true })); // desktop has no tabs
  render(<CategoriesBrowse categories={[]} brands={[]} />);
  expect(replace).toHaveBeenCalledWith('/brands');
  vi.unstubAllGlobals();
  window.location.hash = '';
});

it('the footer year follows the calendar when the page was saved last year', () => {
  render(<Footer year={2020} />);
  expect(screen.getByText(new RegExp(`© ${new Date().getFullYear()} Akinfo`))).toBeInTheDocument();
});
