'use client';

import { useState } from 'react';
import type { Product } from '@/lib/types';
import { ProductCard } from './ProductCard';
import { SectionHead } from './SectionHead';
import { Segmented } from './Segmented';

export interface ProductTab {
  key: string;
  label: string;
  products: Product[];
  viewAllHref?: string;
}

/**
 * Hot Selling — the New App's HotSellingSection: eyebrow "Trending" + "Hot Selling", a segmented
 * control (Tools / Spare Parts / Stencil & IC), and a horizontal rail of the selected tab. "View
 * All" follows the selected tab. Empty tabs still show (with an empty state), like the app.
 */
export function HotSellingRail({ tabs }: { tabs: ProductTab[] }) {
  const [active, setActive] = useState(0);
  if (!tabs.length) return null;
  const cur = tabs[Math.min(active, tabs.length - 1)]!;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow="Trending" title="Hot Selling" seeAllHref={cur.viewAllHref} />
      {tabs.length > 1 && (
        <div className="mt-3 overflow-x-auto scrollbar-hide">
          <Segmented options={tabs} selected={active} onSelect={setActive} />
        </div>
      )}
      {cur.products.length ? (
        <div className="scrollbar-hide mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
          {cur.products.slice(0, 10).map((p) => (
            <div key={String(p.pro_id)} className="w-[44%] shrink-0 snap-start sm:w-[210px]">
              <ProductCard p={p} />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 py-8 text-[14px] text-ink-soft">Nothing in {cur.label} right now — pick another above.</p>
      )}
    </section>
  );
}

/**
 * Back in Stock — the New App's BackInStockSection: eyebrow "Restocked" + "Back in Stock" +
 * subtitle, a segmented control (Tools / Spare Parts) when both are present, and a grid of up to 4.
 */
export function BackInStockTabs({ tabs }: { tabs: ProductTab[] }) {
  const [active, setActive] = useState(0);
  if (!tabs.length) return null;
  const cur = tabs[Math.min(active, tabs.length - 1)]!;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow="Restocked" title="Back in Stock" subtitle="Products that returned to stock" seeAllHref={cur.viewAllHref} />
      {tabs.length > 1 && (
        <div className="mt-3 overflow-x-auto scrollbar-hide">
          <Segmented options={tabs} selected={active} onSelect={setActive} />
        </div>
      )}
      {/* Same card width as the rails (not a stretched 4-col grid, which made these boxes too big on
          desktop): 2 per row on mobile, a left-aligned row of rail-width cards on desktop. */}
      <div className="mt-4 flex flex-wrap gap-3 sm:gap-4">
        {cur.products.slice(0, 4).map((p) => (
          <div key={String(p.pro_id)} className="w-[46%] sm:w-[210px]">
            <ProductCard p={p} />
          </div>
        ))}
      </div>
    </section>
  );
}
