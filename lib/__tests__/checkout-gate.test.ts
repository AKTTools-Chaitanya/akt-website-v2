import { describe, expect, it } from 'vitest';
import { checkoutGateView, shouldAutoOpenLogin } from '../checkout-gate';

/**
 * The checkout entry gate decides what a signed-out / empty-cart customer sees. These pin the
 * direct-checkout behaviour: a Checkout click opens the LoginModal straight away (no intermediate
 * sign-in page), the customer stays on /checkout, and nothing here ever redirects to Home.
 */

describe('shouldAutoOpenLogin', () => {
  it('opens the modal once when a signed-out customer reaches a ready checkout', () => {
    expect(shouldAutoOpenLogin(true, /* isServer */ false, /* alreadyOpened */ false)).toBe(true);
  });
  it('does not reopen after it has already been opened/dismissed (respects the customer)', () => {
    expect(shouldAutoOpenLogin(true, false, true)).toBe(false);
  });
  it('does not open before the cart context is ready', () => {
    expect(shouldAutoOpenLogin(false, false, false)).toBe(false);
  });
  it('never opens for a signed-in customer', () => {
    expect(shouldAutoOpenLogin(true, true, false)).toBe(false);
  });
});

describe('checkoutGateView', () => {
  const base = { ready: true, isServer: false, modalOpen: false, cartCount: 2 };

  it('shows a skeleton until the cart context is ready', () => {
    expect(checkoutGateView({ ...base, ready: false })).toBe('loading');
  });

  it('signed out with the modal OPEN shows the checkout skeleton behind it — never an intermediate page', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: true })).toBe('signin');
  });

  it('signed out with the modal CLOSED shows the quiet fallback (so a dismissal is not a dead end)', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: false })).toBe('signin-dismissed');
  });

  it('signed in with an empty cart shows the empty-cart gate', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 0 })).toBe('empty');
    expect(checkoutGateView({ ...base, isServer: true, cartCount: null })).toBe('empty');
  });

  it('signed in with items renders the real checkout', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 3 })).toBe('ready');
  });

  it('cart contents (count) are irrelevant while signed out — sign-in comes first, cart is preserved', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: true, cartCount: 0 })).toBe('signin');
  });
});
