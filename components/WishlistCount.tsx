'use client';

import Link from 'next/link';
import { useWishlist } from '@/lib/wishlist';

/**
 * Wishlist icon for the mobile app-style top bar (browse + PDP). The cart already lives in the bottom
 * tab bar, so the header's product-action slot shows the WISHLIST instead of a second cart icon — a
 * heart linking to the saved-products screen, with a live count badge.
 */
export function WishlistCount() {
  const { count, ready } = useWishlist();
  return (
    <Link
      href="/account/wishlist"
      aria-label="Wishlist"
      className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
    >
      <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20.8 6.6a5 5 0 0 0-7-.2l-1.8 1.7-1.8-1.7a5 5 0 1 0-6.8 7.3l8.6 8.3 8.6-8.3a5 5 0 0 0 .2-7.1z" />
      </svg>
      {ready && count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 font-mono text-[10px] font-bold text-white">{count}</span>
      )}
    </Link>
  );
}
