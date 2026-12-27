import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProductCard } from '../ProductCard';
import type { Product } from '@/lib/types';

// Isolate the card's own presentation from its interactive children.
vi.mock('@/components/QuickAdd', () => ({
  QuickAdd: (p: { disabled?: boolean }) => <div data-testid="quickadd" data-disabled={String(!!p.disabled)} />,
}));
vi.mock('@/components/WishlistButton', () => ({ WishlistButton: () => <div data-testid="wishlist" /> }));
vi.mock('@/components/SelectItemLink', () => ({
  SelectItemLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('next/image', () => ({ default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} /> }));

const product = (o: Partial<Product>): Product =>
  ({
    pro_id: 1, pro_name: 'Soldering Iron', pro_url: 'soldering-iron', pro_image: 'https://x/a.jpg',
    pro_description: '', pro_actual_price: 1000, pro_discounted_price: 800, qty: 5, ...o,
  });

describe('ProductCard (home/PDP/search shelf card)', () => {
  it('on sale: shows the discount pill, the sale price + struck MRP, and the Save figure, with an enabled add', () => {
    render(<ProductCard p={product({ pro_actual_price: 1000, pro_discounted_price: 800, qty: 5 })} />);
    expect(screen.getByText('20% off')).toBeInTheDocument();
    expect(screen.getByText('₹800')).toBeInTheDocument();
    expect(screen.getByText('₹1,000')).toBeInTheDocument(); // struck MRP
    expect(screen.getByText('Save ₹200')).toBeInTheDocument();
    expect(screen.getByTestId('quickadd')).toHaveAttribute('data-disabled', 'false');
  });

  it('not on sale: no discount pill, no struck MRP, no Save line', () => {
    render(<ProductCard p={product({ pro_actual_price: 500, pro_discounted_price: 500, qty: 5 })} />);
    expect(screen.queryByText(/% off/)).toBeNull();
    expect(screen.queryByText(/Save ₹/)).toBeNull();
    expect(screen.getByText('₹500')).toBeInTheDocument();
  });

  it('out of stock: shows Sold out, hides the discount pill, and disables the add', () => {
    render(<ProductCard p={product({ qty: 0, pro_actual_price: 1000, pro_discounted_price: 800 })} />);
    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0);
    expect(screen.queryByText('20% off')).toBeNull(); // no sale pill on an unavailable item
    expect(screen.getByTestId('quickadd')).toHaveAttribute('data-disabled', 'true');
  });

  it.each([
    [{ min_order: 3, jump_value: 1 }, 'Minimum 3'],
    [{ min_order: 3, jump: 1 }, 'Minimum 3'],
    [{ min_order: 3 }, 'Minimum 3'],
    [{ min_order: 30, jump: 30 }, 'Pack of 30'],
  ])('minimum order %o reads "%s"', (o, label) => {
    render(<ProductCard p={product(o)} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('links to the product via its slug', () => {
    render(<ProductCard p={product({ pro_url: 'soldering-iron' })} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringContaining('soldering-iron'));
  });
});
