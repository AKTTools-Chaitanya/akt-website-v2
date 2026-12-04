'use client';

import { useEffect, useState } from 'react';
import { getRecentlyViewedIds } from '@/lib/recently-viewed';
import { ProductCard } from './ProductCard';
import type { Product } from '@/lib/types';

/**
 * "Recently viewed" rail — the device remembers product ids (localStorage); this fetches their LIVE
 * prices/stock on mount (/api/products/by-ids) so nothing is shown stale. Renders nothing on the
 * server / first paint and nothing when empty, so it never touches the shared ISR cache or SEO.
 * Placement mirrors the New App: near the bottom of the home, before Learn & Grow.
 */
export function RecentlyViewed() {
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    const ids = getRecentlyViewedIds();
    if (!ids.length) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/products/by-ids', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        });
        const j = await r.json().catch(() => ({}));
        if (alive && j?.data?.products) setProducts(j.data.products);
      } catch {
        /* a convenience rail — stay silent on failure */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (products.length === 0) return null;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">Recently viewed</h2>
      <div className="scrollbar-hide mt-4 flex snap-x gap-3 overflow-x-auto pb-1 sm:gap-4">
        {products.map((p) => (
          <div key={String(p.pro_id ?? (p as { id?: string }).id)} className="w-[150px] shrink-0 snap-start sm:w-[180px]">
            <ProductCard p={p} listName="Recently viewed" />
          </div>
        ))}
      </div>
    </section>
  );
}
