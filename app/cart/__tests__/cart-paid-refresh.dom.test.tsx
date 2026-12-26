// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { markPaymentInFlight, clearPaymentInFlight } from '@/lib/checkout-resume-marker';

/**
 * AKT-CARTSYNC (P1 cart-lifecycle fix) — after a backend-confirmed PAID order the backend clears the
 * purchased cart rows (AKT-CARTCLR, verified on staging), but the V2 CartProvider is initialised once at
 * app load and is not otherwise re-read on navigation, so the Cart page kept showing a STALE pre-payment
 * snapshot while Checkout's fresh read correctly reported empty. The fix re-reads the AUTHORITATIVE
 * server cart via refresh() on EVERY cart view — both an ordinary visit and a genuine return from a
 * payment excursion with nothing to resume (the PAID case) — so a ghost line cleared out-of-band can
 * never linger. The forward-to-checkout path stays marker-gated (an ordinary visit is never bounced).
 * These tests pin that wiring and its scope.
 *
 * Covers owner tests: A/B (paid → products gone from Cart, Cart agrees with Checkout via the shared
 * server read), C/D (reload / browser-return re-reads — the durable sessionStorage marker survives both),
 * F (refresh is an idempotent GET; the marker + forwardingRef keep it bounded — no loop), G (an ordinary
 * cart visit reconciles with the server but never probes outstanding or forwards). E (post-order items preserved) is guaranteed
 * by adopting server truth: refresh() reads the server cart, which the backend's `created_on` guard leaves
 * post-order additions in — the client never deletes locally.
 */

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  cart: {
    items: [] as unknown[],
    subtotal: 0,
    summary: null as unknown,
    ready: true,
    mode: 'guest' as const,
    syncing: false,
    setQty: vi.fn(),
    remove: vi.fn(),
    applyCoupon: vi.fn(),
    removeCoupon: vi.fn(),
    refresh: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: h.replace }) }));
vi.mock('next/link', () => ({ default: ({ children, ...p }: Record<string, unknown> & { children?: unknown }) => <a {...p}>{children as never}</a> }));
vi.mock('@/lib/cart', () => ({
  useCart: () => h.cart,
  packOf: () => ({ min: 1, jump: 1, max: null }),
  stepUp: () => 1,
  stepDown: () => 0,
}));
vi.mock('@/components/cart/RewardsTrack', () => ({ RewardsTrack: () => null }));
vi.mock('@/components/cart/CouponSheet', () => ({ CouponSheet: () => null }));
vi.mock('@/components/cart/CouponWin', () => ({ CouponWin: () => null }));
vi.mock('@/components/checkout/Primitives', () => ({ Skeleton: () => null, StickyBar: () => null }));
vi.mock('@/lib/gtm', () => ({ track: { viewCart: vi.fn(), removeFromCart: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ itemFromCartItem: () => ({}), useTrackOnce: () => {} }));
vi.mock('@/lib/coupon-offer', () => ({ pickBestOffer: () => null }));
vi.mock('@/lib/media', () => ({ mediaUrl: (x: string) => x }));

// Import AFTER the mocks are registered.
import CartPage from '@/app/cart/page';

describe('Cart page — AKT-CARTSYNC refresh on return from payment', () => {
  beforeEach(() => {
    h.cart.refresh.mockClear();
    h.replace.mockClear();
    clearPaymentInFlight();
    // default: outstanding returns no resumable order
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: null }) }) as unknown as typeof fetch;
  });
  afterEach(() => { vi.restoreAllMocks(); clearPaymentInFlight(); });

  it('G: an ordinary cart visit (no payment marker) reconciles with the server but never probes outstanding or forwards', async () => {
    render(<CartPage />);
    // give any async effect a chance to run
    await new Promise((r) => setTimeout(r, 20));
    // AKT-CARTSYNC: an ordinary view re-reads the authoritative server cart so a ghost line cleared
    // out-of-band (e.g. by the backend after a PAID order) can never linger while Checkout reports empty.
    expect(h.cart.refresh).toHaveBeenCalled();
    // ...but it must NOT probe the outstanding-order endpoint and must NEVER bounce the visit to checkout.
    expect(global.fetch).not.toHaveBeenCalled();
    expect(h.replace).not.toHaveBeenCalled();
  });

  it('A/B/C/D: return from payment with nothing to resume (PAID) re-reads the server cart', async () => {
    markPaymentInFlight(); // durable marker — survives the reload/return the real flow depends on
    render(<CartPage />);
    await waitFor(() => expect(h.cart.refresh).toHaveBeenCalled());
    // it adopts server truth, it does NOT forward to checkout in this branch
    expect(h.replace).not.toHaveBeenCalled();
  });

  it('non-paid resumable order still forwards to checkout and does NOT hit the refresh path', async () => {
    markPaymentInFlight();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { order_id: 'ORDER-1' } }) }) as unknown as typeof fetch;
    render(<CartPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/checkout'));
    expect(h.cart.refresh).not.toHaveBeenCalled();
  });

  it('F: a repeated return trigger re-reads at most once per trigger (idempotent GET, no loop)', async () => {
    markPaymentInFlight();
    render(<CartPage />);
    await waitFor(() => expect(h.cart.refresh).toHaveBeenCalledTimes(1));
    // a second visibility→visible return triggers exactly one more authoritative read, never a loop
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.cart.refresh.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
