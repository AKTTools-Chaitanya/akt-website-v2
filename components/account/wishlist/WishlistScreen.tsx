'use client';

import Link from 'next/link';
import { useWishlist } from '@/lib/wishlist';
import { useAuthModal } from '@/lib/auth-modal';
import { ProductGrid } from '@/components/ProductGrid';

/**
 * Wishlist (G3.5) — Option A. The customer's saved products as standard V2 product cards (each card's
 * heart is filled and removes on tap, via the shared WishlistProvider). Membership + mutations live in
 * the provider; this screen is just the saved-list surface with loading / empty / error / signed-out
 * states. Navigation to a product goes through the card's own product link.
 */
export function WishlistScreen() {
  const { ready, mode, error, products, refresh } = useWishlist();
  const { openLogin } = useAuthModal();
  const loading = !ready || mode === 'loading';

  return (
    <div className="container-x py-8">
      <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">Wishlist</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">My Wishlist</h1>

      {loading && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-64 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}
        </div>
      )}

      {!loading && mode === 'guest' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to see the products you’ve saved.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {!loading && mode === 'server' && error && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Your wishlist could not be loaded.</p>
          <button onClick={refresh} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {!loading && mode === 'server' && !error && products.length === 0 && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-12 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-alt text-ink-muted">
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20.8 6.6a5 5 0 0 0-8.8-2.2A5 5 0 0 0 3.2 6.6c0 4.4 8.8 10 8.8 10s8.8-5.6 8.8-10Z" /></svg>
          </span>
          <p className="mt-4 text-base font-semibold text-ink">Nothing saved yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">Tap the heart on any product to keep it here for later.</p>
          <Link href="/categories" className="mt-5 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Browse products</Link>
        </div>
      )}

      {!loading && mode === 'server' && !error && products.length > 0 && (
        <div className="mt-6">
          <ProductGrid products={products} listName="Wishlist" />
        </div>
      )}
    </div>
  );
}
