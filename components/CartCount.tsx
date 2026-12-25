'use client';

import { useCart } from '@/lib/cart';
import { uiCards } from '@/lib/theme';

/**
 * Live cart button — opens the mini-cart drawer.
 *   - 'pill'  (default, desktop header): ink pill with the subtotal in mono + red count badge.
 *   - 'icon'  (mobile app-style top bar): a plain cart outline + red count badge, no price.
 */
export function CartCount({ variant = 'pill' }: { variant?: 'pill' | 'icon' }) {
  const { count, subtotal, ready, openDrawer } = useCart();
  const badge = ready && count > 0 && (
    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 font-mono text-[10px] font-bold text-white">
      {count}
    </span>
  );

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={openDrawer}
        aria-label="Open cart"
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
      >
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" />
          <path d="M2 3h2.2l2.1 12.4a1.5 1.5 0 0 0 1.5 1.2h9a1.5 1.5 0 0 0 1.5-1.2L21 7H5.4" />
        </svg>
        {badge}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label="Open cart"
      className="relative flex items-center gap-2 rounded-lg bg-ink px-3 py-2 text-white transition hover:bg-black"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" />
        <path d="M2 3h2.2l2.1 12.4a1.5 1.5 0 0 0 1.5 1.2h9a1.5 1.5 0 0 0 1.5-1.2L21 7H5.4" />
      </svg>
      {uiCards ? (
        <span className="text-sm font-bold">Cart</span>
      ) : (
        <span className="font-mono text-xs font-bold tabular-nums">
          {ready && subtotal > 0 ? `₹${subtotal.toLocaleString('en-IN')}` : '₹0'}
        </span>
      )}
      {badge}
    </button>
  );
}
