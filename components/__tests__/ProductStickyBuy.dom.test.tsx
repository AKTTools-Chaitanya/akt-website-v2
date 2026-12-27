import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Shared mock state (hoisted so the vi.mock factories can see it).
const h = vi.hoisted(() => ({
  state: { items: [] as Array<{ id: string; qty: number; name: string; price: number; image: string; slug: string }>, soldOut: new Set<string>() },
  add: vi.fn(),
  setQty: vi.fn(),
  track: { addToCart: vi.fn(), removeFromCart: vi.fn() },
}));
vi.mock('@/lib/cart', () => ({
  useCart: () => ({ items: h.state.items, add: h.add, setQty: h.setQty, isSoldOut: (id: string) => h.state.soldOut.has(id) }),
}));
vi.mock('@/lib/gtm', () => ({ track: h.track }));
vi.mock('@/lib/analytics', () => ({ itemFromCartItem: (x: unknown) => x }));
vi.mock('@/lib/price', () => ({ formatINR: (n: number) => `₹${n}` }));

import { ProductStickyBuy } from '../ProductStickyBuy';

const ITEM = { id: 'p1', name: 'Widget', price: 498, image: '', slug: 'widget' };
const PACK1 = { min: 1, jump: 1, max: null as number | null };

function setup(props: Partial<ComponentProps<typeof ProductStickyBuy>> = {}) {
  return render(
    <ProductStickyBuy item={ITEM} pack={PACK1} available priceUnavailable={false} {...props} />,
  );
}

beforeEach(() => {
  h.state.items = [];
  h.state.soldOut = new Set();
  h.add.mockClear();
  h.setQty.mockClear();
  h.track.addToCart.mockClear();
  h.track.removeFromCart.mockClear();
});

describe('ProductStickyBuy (PDP mobile sticky add bar)', () => {
  it('empty cart, in stock → shows price + a pack-named CTA ("Add pack of 5"); clicking adds the MOQ minimum and tracks', async () => {
    setup({ pack: { min: 5, jump: 5, max: 50 } });
    expect(screen.getByText('₹498')).toBeInTheDocument();
    expect(screen.getByText(/Min 5/)).toBeInTheDocument(); // MOQ summary when min > 1
    // A wholesale pack names the pack on the CTA, as in the New App (min === 1 keeps "Add to cart").
    await userEvent.click(screen.getByRole('button', { name: /Add pack of 5/i }));
    expect(h.add).toHaveBeenCalledWith(ITEM, 5); // first add = min_order, not 1
    expect(h.track.addToCart).toHaveBeenCalledTimes(1);
  });

  it('minimum 3, any number above it → "Minimum 3" and "Add 3 to cart", never "pack"', async () => {
    setup({ pack: { min: 3, jump: 1, max: null } });
    expect(screen.getByText('Minimum 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add 3 to cart' }));
    expect(h.add).toHaveBeenCalledWith(ITEM, 3);
  });

  it('shows "per piece" when the minimum order is 1', () => {
    setup();
    expect(screen.getByText('per piece')).toBeInTheDocument();
  });

  it('a line in the cart → morphs into the − n + stepper; + and − step by jump_value and track each', async () => {
    h.state.items = [{ ...ITEM, qty: 10 }];
    setup({ pack: { min: 5, jump: 5, max: 50 } });
    expect(screen.queryByRole('button', { name: /Add to cart/i })).toBeNull();
    expect(screen.getByText('10')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 15);
    expect(h.track.addToCart).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 5);
    expect(h.track.removeFromCart).toHaveBeenCalledTimes(1);
  });

  it('decreasing below the minimum removes the line (setQty 0)', async () => {
    h.state.items = [{ ...ITEM, qty: 5 }];
    setup({ pack: { min: 5, jump: 5, max: 50 } });
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 0); // below MOQ → remove, never a sub-minimum qty
    expect(h.track.removeFromCart).toHaveBeenCalledTimes(1);
  });

  it('the + button is disabled at max_order (never exceeds the cap)', async () => {
    h.state.items = [{ ...ITEM, qty: 50 }];
    setup({ pack: { min: 5, jump: 5, max: 50 } });
    const inc = screen.getByRole('button', { name: /Increase quantity/i });
    expect(inc).toBeDisabled();
    await userEvent.click(inc);
    expect(h.setQty).not.toHaveBeenCalled();
  });

  it('out of stock with an empty cart → "Out of stock", no Add button', () => {
    setup({ available: false });
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to cart/i })).toBeNull();
  });

  it('price unavailable → "Price on request", purchase disabled', () => {
    setup({ priceUnavailable: true });
    expect(screen.getByText('Price on request')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to cart/i })).toBeNull();
  });
});
