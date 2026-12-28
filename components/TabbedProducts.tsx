'use client';

import { useState } from 'react';
import type { Product } from '@/lib/types';
import { ProductCard } from './ProductCard';
import { RowArrows, useSlidingRow } from './RowArrows';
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
              <ProductCard p={p} listName="Hot Selling" />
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
 * subtitle, a segmented control (Tools / Spare Parts) when both are present, and one sliding row holding every
 * product given (up to 20). Desktop gets arrows, phones swipe.
 */
export function BackInStockTabs({ tabs }: { tabs: ProductTab[] }) {
  const [active, setActive] = useState(0);
  const { row, edge, measure, move } = useSlidingRow(active);
  if (!tabs.length) return null;
  const cur = tabs[Math.min(active, tabs.length - 1)]!;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow="Restocked" title="Back in Stock" subtitle="Products that returned to stock" seeAllHref={cur.viewAllHref} arrows={<RowArrows of="products" edge={edge} move={move} />} />
      {tabs.length > 1 && (
        <div className="mt-3 overflow-x-auto scrollbar-hide">
          <Segmented options={tabs} selected={active} onSelect={setActive} />
        </div>
      )}
      {/* Same card width as the other rails. The key gives each tab a new row, so it opens at its start. */}
      <div key={cur.key} ref={row} onScroll={measure} className="scrollbar-hide mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1" data-testid="back-in-stock-row">
        {cur.products.map((p) => (
          <div key={String(p.pro_id)} className="w-[44%] shrink-0 snap-start sm:w-[210px]">
            <ProductCard p={p} listName="Back in Stock" />
          </div>
        ))}
      </div>
    </section>
  );
}
