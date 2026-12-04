'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { getRecentlyViewed, type RecentItem } from '@/lib/recently-viewed';
import { productUrl } from '@/lib/config';
import { formatINR } from '@/lib/price';

/**
 * "Recently viewed" home rail — a per-viewer convenience from localStorage. Renders nothing on the
 * server / first paint (and nothing when empty), so it never affects the shared ISR cache or SEO.
 */
export function RecentlyViewed() {
  const [items, setItems] = useState<RecentItem[]>([]);
  useEffect(() => {
    setItems(getRecentlyViewed());
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">Recently viewed</h2>
      </div>
      <div className="scrollbar-hide mt-4 flex snap-x gap-3 overflow-x-auto pb-1 sm:gap-4">
        {items.map((p) => (
          <Link
            key={p.id}
            href={productUrl(p.slug)}
            className="group flex w-[150px] shrink-0 snap-start flex-col rounded-card border border-surface-border bg-surface p-1.5 sm:w-[170px]"
          >
            <div className="relative aspect-square overflow-hidden rounded-[10px] bg-surface">
              {p.image ? (
                <Image src={p.image} alt={p.name} fill sizes="170px" className="object-contain p-2.5" />
              ) : (
                <div className="flex h-full items-center justify-center text-[12px] text-ink-muted">No image</div>
              )}
            </div>
            <p className="mt-1.5 line-clamp-2 min-h-[32px] px-0.5 text-[13px] leading-[16px] text-ink">{p.name}</p>
            <div className="mt-1 flex items-baseline gap-1.5 px-0.5 pb-1">
              <span className="text-[14px] font-bold leading-[16px] text-ink">{formatINR(p.price)}</span>
              {p.mrp && p.mrp > p.price && <span className="text-[13px] leading-[16px] text-ink-muted line-through">{formatINR(p.mrp)}</span>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
