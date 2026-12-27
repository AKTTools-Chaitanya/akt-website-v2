import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ items: [] as unknown[], setQty: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/cart', async (orig) => ({
  ...(await orig<typeof import('@/lib/cart')>()),
  useCart: () => ({ items: h.items, count: 1, subtotal: 0, summary: null, drawerOpen: true, closeDrawer: vi.fn(), setQty: h.setQty, remove: h.remove, syncing: false, mode: 'guest' }),
}));
vi.mock('@/lib/gtm', () => ({ track: { viewCart: vi.fn(), removeFromCart: vi.fn() } }));

import { CartDrawer } from '../CartDrawer';

const line = (o: object) => ({ id: '9', name: 'Glass', price: 10, image: '', slug: 'glass', qty: 3, minOrder: 3, jumpValue: 1, ...o });
beforeEach(() => { h.setQty.mockClear(); h.remove.mockClear(); });

describe('cart drawer minus', () => {
  it('is off at the minimum; Remove still works', async () => {
    h.items = [line({})];
    render(<CartDrawer />);
    expect(screen.getByText('Minimum 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decrease' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(h.remove).toHaveBeenCalledWith('9');
  });
  it('steps down above the minimum', async () => {
    h.items = [line({ qty: 4 })];
    render(<CartDrawer />);
    await userEvent.click(screen.getByRole('button', { name: 'Decrease' }));
    expect(h.setQty).toHaveBeenCalledWith('9', 3);
  });
  it('a pack keeps its wording, and is off at one pack', () => {
    h.items = [line({ qty: 30, minOrder: 30, jumpValue: 30 })];
    render(<CartDrawer />);
    expect(screen.getByText('Pack of 30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decrease' })).toBeDisabled();
  });
});
