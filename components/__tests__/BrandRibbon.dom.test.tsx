import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BrandRibbon } from '../BrandRibbon';
import { homepageBrands } from '@/lib/brands';

vi.mock('next/image', () => ({ default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} /> }));

const b = (id: number, name: string) => ({ brand_id: id, brand_name: name, slug: name.toLowerCase().replace(/ /g, '-'), brand_image: `https://x/${id}.png` });
const names = (list: { brand_name: string }[]) => list.map((x) => x.brand_name);

describe('homepageBrands', () => {
  const chosen = [b(3, 'Sunshine'), b(5, 'Mechanic')];
  it('keeps the chosen brands first, adds the rest once, leaves out non-brands', () => {
    const all = [b(29, 'IFIXES'), { ...b(3, 'Sunshine'), brand_id: '3' }, b(22, 'Combo Offer'), b(12, 'Refurbished'), b(14, 'Other'), b(20, 'Black Stencil'), b(5, 'Mechanic'), b(21, 'Mechanic Stencil')];
    expect(names(homepageBrands(chosen, all))).toEqual(['Sunshine', 'Mechanic', 'IFIXES', 'Mechanic Stencil']);
  });
  it('shows the chosen ones when the full list failed, still without the hidden ones', () => {
    const hidden = { brand_id: 99, brand_name: 'Black Stencil', slug: 'black-stencil' };
    expect(homepageBrands([...chosen, hidden], [])).toEqual(chosen);
  });
});

describe('BrandRibbon arrows', () => {
  it('scroll the row, and stop at each end', () => {
    render(<BrandRibbon title="Popular Brands" brands={[b(1, 'A'), b(2, 'B')]} seeAllHref="/brands" />);
    expect(screen.getByRole('link', { name: /See all/ })).toHaveAttribute('href', '/brands');
    const row = screen.getByTestId('brand-row');
    Object.defineProperties(row, { clientWidth: { value: 500 }, scrollWidth: { value: 1500 } });
    row.scrollBy = vi.fn() as unknown as typeof row.scrollBy;
    fireEvent.scroll(row);
    expect(screen.getByRole('button', { name: 'Previous brands' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'More brands' }));
    expect(row.scrollBy).toHaveBeenCalledWith({ left: 400, behavior: 'smooth' });
    row.scrollLeft = 1000;
    fireEvent.scroll(row);
    expect(screen.getByRole('button', { name: 'More brands' })).toHaveAttribute('aria-disabled', 'true');
  });
});
