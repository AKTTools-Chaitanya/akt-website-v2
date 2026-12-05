'use client';

import { useWishlist } from '@/lib/wishlist';
import type { Product } from '@/lib/types';

/**
 * Wishlist heart — a client island on the shared ProductCard (and anywhere a product is shown). Reads
 * membership from the WishlistProvider (`has`) and toggles add/remove. A filled red heart = saved. The
 * click is swallowed (preventDefault/stopPropagation) so it never triggers the card's product link.
 * Signed-out taps open the login modal (handled in the provider) and call no API.
 */
export function WishlistButton({ product }: { product: Product }) {
  const { has, toggle } = useWishlist();
  const pid = Number(product.pro_id ?? (product as { id?: number }).id) || 0;
  const saved = has(pid);

  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggle(product);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${product.pro_name} from wishlist` : `Save ${product.pro_name} to wishlist`}
      className={`absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 shadow-sm transition ${saved ? 'text-brand' : 'text-ink-muted hover:text-brand'}`}
    >
      <svg className="h-[17px] w-[17px]" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20.8 6.6a5 5 0 0 0-8.8-2.2A5 5 0 0 0 3.2 6.6c0 4.4 8.8 10 8.8 10s8.8-5.6 8.8-10Z" />
      </svg>
    </button>
  );
}
