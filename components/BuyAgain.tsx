'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ProductCard } from './ProductCard';
import type { Product } from '@/lib/types';

const DEFAULT_MAX = 10;

/**
 * "Order again" home rail — the products this customer has already paid for, newest first
 * (/api/buy-again → api-app-buy-again ids + live catalogue prices). The server-owned equivalent of
 * the New App's BuyAgainSection. Renders nothing for guests / empty history / on failure, so it never
 * touches the shared ISR cache or the guest home, and never leaves a gap. "View all" opens the full
 * purchase history when there is more than the rail shows.
 *
 * `max` is the admin's `max_items` (from the server section placeholder, via HomeSections) — how many
 * cards the rail shows and the threshold for "View all", matching the New App's `section.max`.
 */
export function BuyAgain({ max = DEFAULT_MAX }: { max?: number }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/buy-again', { cache: 'no-store' });
        if (!r.ok) return; // 401 guest, 502 unavailable → stay silent
        const j = await r.json().catch(() => ({}));
        if (alive && j?.data?.products?.length) {
          setProducts(j.data.products);
          setMeta(j.data.meta ?? {});
          setTotal(Number(j.data.total) || j.data.products.length);
        }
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
    <section className="mt-10 bg-surface-alt py-6 sm:mt-12">
      <div className="container-x flex items-end justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">
          <svg className="h-5 w-5 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></svg>
          Order again
        </h2>
        {total > max && (
          <Link href="/account/buy-again" className="inline-flex shrink-0 items-center gap-1 pb-1 text-[13px] font-bold text-ink transition hover:text-brand">
            View all
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
      </div>
      <div className="scrollbar-hide container-x mt-4 flex snap-x gap-3 overflow-x-auto pb-1 sm:gap-4">
        {products.slice(0, max).map((p) => {
          const id = String(p.pro_id ?? (p as { id?: string }).id);
          return (
            <div key={id} className="w-[150px] shrink-0 snap-start sm:w-[180px]">
              <ProductCard p={p} listName="Order again" meta={meta[id]} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
