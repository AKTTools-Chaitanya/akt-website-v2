import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Shared mock state (hoisted so the vi.mock factories can see it).
const h = vi.hoisted(() => ({
  state: { items: [] as Array<{ id: string; qty: number; name: string; price: number; image: string; slug: string; minOrder?: number; jumpValue?: number; maxOrder?: number }>, soldOut: new Set<string>() },
  add: vi.fn(),
  setQty: vi.fn(),
  track: { addToCart: vi.fn(), removeFromCart: vi.fn() },
}));
vi.mock('@/lib/cart', async (importOriginal) => ({
  // keep the real pure pack helpers (packOf/stepUp/stepDown); only useCart is stubbed
  ...(await importOriginal<typeof import('@/lib/cart')>()),
  useCart: () => ({ items: h.state.items, add: h.add, setQty: h.setQty, isSoldOut: (id: string) => h.state.soldOut.has(id) }),
}));
vi.mock('@/lib/gtm', () => ({ track: h.track }));
vi.mock('@/lib/analytics', () => ({ itemFromCartItem: (x: unknown) => x }));

import { QuickAdd } from '../QuickAdd';

const ITEM = { id: 'p1', name: 'Widget', price: 100, image: '', slug: 'widget' };

beforeEach(() => {
  h.state.items = [];
  h.state.soldOut = new Set();
  h.add.mockClear();
  h.setQty.mockClear();
  h.track.addToCart.mockClear();
  h.track.removeFromCart.mockClear();
});

describe('QuickAdd (cart stepper)', () => {
  it('with nothing in the cart, shows Add and adds one unit + tracks add_to_cart', async () => {
    render(<QuickAdd item={ITEM} />);
    await userEvent.click(screen.getByRole('button', { name: /Add Widget to cart/i }));
    expect(h.add).toHaveBeenCalledWith(ITEM, 1);
    expect(h.track.addToCart).toHaveBeenCalledTimes(1);
  });

  it('with a line present, shows the stepper; + and − set the exact qty and track each unit', async () => {
    h.state.items = [{ ...ITEM, qty: 2 }];
    render(<QuickAdd item={ITEM} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 3);
    expect(h.track.addToCart).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 1);
    expect(h.track.removeFromCart).toHaveBeenCalledTimes(1);
  });

  it('PACK line: + steps by the pack size, − above the floor steps down by the pack size', async () => {
    h.state.items = [{ ...ITEM, qty: 60, minOrder: 30, jumpValue: 30 }];
    render(<QuickAdd item={ITEM} />);
    await userEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 90); // 60 + 30, not 61
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 30); // 60 − 30, not 59
  });

  it('PACK line AT the floor: − deliberately REMOVES (setQty 0) and the control reads "Remove"', async () => {
    h.state.items = [{ ...ITEM, qty: 30, minOrder: 30, jumpValue: 30 }];
    render(<QuickAdd item={ITEM} />);
    await userEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(h.setQty).toHaveBeenCalledWith('p1', 0); // the exact video bug, now intentional
  });

  it('a live sold-out refusal with an EMPTY cart stops inviting a tap (Out of stock)', () => {
    h.state.soldOut = new Set(['p1']);
    render(<QuickAdd item={ITEM} />);
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add/i })).toBeNull();
  });

  it('but a sold-out refusal KEEPS the stepper when a line already exists, so the customer can still reduce it', () => {
    h.state.soldOut = new Set(['p1']);
    h.state.items = [{ ...ITEM, qty: 1 }];
    render(<QuickAdd item={ITEM} />);
    expect(screen.queryByText('Out of stock')).toBeNull();
    expect(screen.getByRole('button', { name: /Decrease quantity/i })).toBeInTheDocument();
  });

  it('the stale-listing `disabled` flag shows Out of stock regardless', () => {
    render(<QuickAdd item={ITEM} disabled />);
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });
});
