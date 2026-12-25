import { describe, expect, it } from 'vitest';
import { chromeFor } from '../chrome';

/**
 * Pins the mobile chrome table to the New App's per-screen decisions
 * (akt-nextgen-app/src/app/shell/chrome.ts @ 4f408f7): search is contextual, the header cart icon
 * shows only on browse/PDP, and the bottom bar hides on focused flows.
 */
describe('chromeFor — contextual mobile search', () => {
  it('Home has no header search (search lives in the hero/content)', () => {
    expect(chromeFor('/').search).toBe('none');
  });
  it('the Search screen keeps the live input', () => {
    expect(chromeFor('/search').search).toBe('input');
  });
  it('browse screens get a search pill', () => {
    for (const p of ['/categories', '/brands', '/product-category/glass', '/product-category/a/b/c', '/collections/best-sellers']) {
      expect(chromeFor(p).search).toBe('pill');
    }
  });
  it('PDP gets a search icon (not a pill/box)', () => {
    expect(chromeFor('/product/details/liulon-ll-sp366').search).toBe('icon');
  });
  it('cart, checkout, account and info pages have NO header search', () => {
    for (const p of ['/cart', '/checkout', '/account', '/account/orders', '/account/wallet', '/about-us', '/privacy-policy']) {
      expect(chromeFor(p).search).toBe('none');
    }
  });
});

describe('chromeFor — header cart icon only where the New App shows it', () => {
  it('shown on browse + PDP', () => {
    for (const p of ['/categories', '/brands', '/product-category/glass', '/collections/x', '/product/details/x']) {
      expect(chromeFor(p).headerCart).toBe(true);
    }
  });
  it('NOT shown on Home, Search, Cart, Checkout or any Account route (no duplicate with the Cart tab)', () => {
    for (const p of ['/', '/search', '/cart', '/checkout', '/account', '/account/wishlist', '/account/orders', '/about-us']) {
      expect(chromeFor(p).headerCart).toBe(false);
    }
  });
});

describe('chromeFor — bottom nav visibility (only the checkout funnel hides it)', () => {
  // The WHOLE /account section keeps the bottom tab bar — a deliberate AKT product decision in
  // chrome.ts (a consistent app-like nav across account; a deviation from the New App, which hides
  // the bar on its pushed task screens). So orders, addresses, wallet, delete and support keep it.
  it('shown on browsing, tab roots, and the whole account section (orders/addresses/wallet/support)', () => {
    for (const p of ['/', '/search', '/categories', '/brands', '/product-category/glass', '/collections/x', '/product/details/x', '/cart', '/account', '/account/wishlist', '/account/buy-again', '/account/orders', '/account/orders/123', '/account/orders/123/invoice', '/account/addresses', '/account/wallet', '/account/delete', '/account/support', '/account/support/requests/abc', '/about-us', '/contact-us']) {
      expect(chromeFor(p).bottomNav).toBe(true);
    }
  });
  it('hidden only on the checkout funnel', () => {
    for (const p of ['/checkout', '/checkout/anything']) {
      expect(chromeFor(p).bottomNav).toBe(false);
    }
  });
});

describe('chromeFor — robustness', () => {
  it('unknown route → ordinary browsing default (bottom bar on, no header search/cart)', () => {
    expect(chromeFor('/something-new')).toEqual({ search: 'none', headerCart: false, bottomNav: true });
  });
  it('null/undefined → treated as Home', () => {
    expect(chromeFor(null).bottomNav).toBe(true);
    expect(chromeFor(undefined).search).toBe('none');
  });
  it('invariant: a header cart icon never appears without a browse/PDP search affordance', () => {
    for (const p of ['/', '/search', '/categories', '/brands', '/product-category/x', '/collections/x', '/product/details/x', '/cart', '/checkout', '/account', '/account/orders']) {
      const c = chromeFor(p);
      if (c.headerCart) expect(['pill', 'icon']).toContain(c.search);
    }
  });
});
