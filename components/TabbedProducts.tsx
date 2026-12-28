'use client';

import { useEffect, useRef, useState } from 'react';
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

/** Cards drawn with the page. The rest of a row is added just before it scrolls into view, which keeps
 *  three 20-card rows from adding a quarter to the home page's HTML. */
const FIRST_CARDS = 8;

/**
 * One sliding row of up to 20 products, with a segmented control when there is more than one tab (Hot
 * Selling, Back in Stock, New Arrivals). "See all" follows the tab. Desktop gets arrows, phones swipe.
 * Only the chosen tab is on the page, so a hidden tab loads no photos. The title also names the list in analytics.
 */
export function TabbedProducts({ id, eyebrow, title, subtitle, tabs }: { id: string; eyebrow?: string; title: string; subtitle?: string; tabs: ProductTab[] }) {
  const [active, setActive] = useState(0);
  const [near, setNear] = useState(false);
  const section = useRef<HTMLElement>(null);
  const { row, edge, measure, move } = useSlidingRow(`${active}${near}`);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return setNear(true);
    const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); seen.disconnect(); } }, { rootMargin: '600px 0px' });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  if (!tabs.length) return null;
  const cur = tabs[Math.min(active, tabs.length - 1)]!;

  return (
    <section ref={section} className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow={eyebrow} title={title} subtitle={subtitle} seeAllHref={cur.viewAllHref} arrows={cur.products.length > 0 && <RowArrows of="products" edge={edge} move={move} />} />
      {tabs.length > 1 && (
        <div className="mt-3 overflow-x-auto scrollbar-hide">
          <Segmented options={tabs} selected={active} onSelect={setActive} />
        </div>
      )}
      {cur.products.length ? (
        // The key gives each tab a new row, so it opens at its start.
        <div key={cur.key} ref={row} onScroll={measure} className="scrollbar-hide mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1" data-testid={`${id}-row`}>
          {(near ? cur.products : cur.products.slice(0, FIRST_CARDS)).map((p) => (
            <div key={String(p.pro_id)} className="w-[44%] shrink-0 snap-start sm:w-[210px]">
              <ProductCard p={p} listName={title} />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 py-8 text-[14px] text-ink-soft">Nothing in {cur.label} right now. Pick another above.</p>
      )}
    </section>
  );
}
