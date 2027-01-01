import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// AKT-CARTOOS regression: react-api's api-get-cart keeps out-of-stock / limited-stock lines in
// `out_of_stock_items` (→ summary.unavailable) and NEVER in `cart_items`, so items[].inStock is
// structurally always true. The cart page must therefore gate the "Proceed to checkout" CTA — and show
// the out-of-stock banner — off summary.unavailable, exactly like the checkout screen (and submit). The
// bug: the cart used only items[].inStock, so on mobile it let the customer Proceed with out-of-stock
// lines and only the checkout screen refused them. These tests lock the cart to the authoritative signal.

const h = vi.hoisted(() => ({
  state: { items: [] as any[], summary: null as any, mode: 'guest' as string, ready: true, syncing: false, subtotal: 0 },
  remove: vi.fn(),
}));

vi.mock('@/lib/cart', () => ({
  useCart: () => ({
    items: h.state.items,
    subtotal: h.state.subtotal,
    summary: h.state.summary,
    ready: h.state.ready,
    mode: h.state.mode,
    syncing: h.state.syncing,
    setQty: vi.fn(),
    remove: h.remove,
    applyCoupon: vi.fn(),
    removeCoupon: vi.fn(),
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: any) => <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>,
}));
vi.mock('@/lib/gtm', () => ({ track: { viewCart: vi.fn(), removeFromCart: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ itemFromCartItem: (x: unknown) => x, useTrackOnce: () => {} }));
vi.mock('@/lib/media', () => ({ mediaUrl: () => '' }));
vi.mock('@/lib/coupon-offer', () => ({ pickBestOffer: () => null }));
vi.mock('@/components/cart/RewardsTrack', () => ({ RewardsTrack: () => null }));
vi.mock('@/components/cart/CouponSheet', () => ({ CouponSheet: () => null }));
vi.mock('@/components/cart/CouponWin', () => ({ CouponWin: () => null }));
// Stub the shared primitives; surface StickyBar's gate so the test can assert the mobile CTA state.
vi.mock('@/components/checkout/Primitives', () => ({
  Skeleton: () => null,
  TrustStrip: () => null,
  StickyBar: ({ primaryLabel, disabled }: { primaryLabel: string; disabled?: boolean }) => (
    <button data-testid="sticky-cta" disabled={!!disabled}>{primaryLabel}</button>
  ),
}));

import CartPage from '../page';

const LINE = { id: '12158', pid: 12158, name: 'Relife T2', slug: 'relife-t2', image: '', price: 199, qty: 4, available: 40, inStock: true, lowStock: false, maxOrder: 0 };

function summaryWith(unavailable: any[]) {
  return {
    items: [LINE],
    unavailable,
    notices: [],
    totals: { subtotal_paise: 79600, promo_paise: 0, coupon_paise: 0, shipping_paise: 0, taxable_paise: 67458, gst_paise: 12142, goods_paise: 79600, grand_paise: 79600, mrp_paise: 79600, savings_paise: 0 },
    display: { subtotal: 796, discount: 0, gst: 121.42, shipping: 0, grand: 796, savings: 0 },
    count: 1,
    total_weight: 0,
    wallet_balance_paise: 0,
    cart_hash: 'x',
    mov: { required_paise: 69900, met: true, shortfall_paise: 0 },
  };
}

beforeEach(() => {
  h.state = { items: [LINE], summary: summaryWith([]), mode: 'guest', ready: true, syncing: false, subtotal: 796 };
  h.remove.mockClear();
});
afterEach(() => cleanup());

describe('CartPage — AKT-CARTOOS: out-of-stock gates checkout on the cart (New App parity)', () => {
  it('with NO unavailable lines: no OOS banner, CTA reads "Proceed to checkout" and is enabled', () => {
    render(<CartPage />);
    expect(screen.queryByTestId('cart-oos-banner')).toBeNull();
    const cta = screen.getByTestId('sticky-cta');
    expect(cta).not.toBeDisabled();
    expect(cta.textContent).toBe('Proceed to checkout');
  });

  it('with ONE server-unavailable line: shows the OOS banner, lists the item, and DISABLES the CTA', () => {
    h.state.summary = summaryWith([{ pid: 999, qty: 1, name: 'Sunshine SS-601E', image: '', reason: 'Out of stock' }]);
    render(<CartPage />);

    const banner = screen.getByTestId('cart-oos-banner');
    expect(banner.textContent).toContain('One item is out of stock');
    // the unavailable line is named so the customer knows which to remove
    expect(screen.getByTestId('cart-unavailable-999')).toBeTruthy();

    const cta = screen.getByTestId('sticky-cta');
    expect(cta).toBeDisabled();
    expect(cta.textContent).toBe('Remove out-of-stock item');
  });

  it('counts TWO unavailable lines (plural copy) and still disables the CTA', () => {
    h.state.summary = summaryWith([
      { pid: 1, qty: 1, name: 'A', image: '', reason: 'Out of stock' },
      { pid: 2, qty: 2, name: 'B', image: '', reason: 'Only 1 left in stock' },
    ]);
    render(<CartPage />);
    expect(screen.getByTestId('cart-oos-banner').textContent).toContain('2 items are out of stock');
    const cta = screen.getByTestId('sticky-cta');
    expect(cta).toBeDisabled();
    expect(cta.textContent).toBe('Remove out-of-stock items');
  });
});
