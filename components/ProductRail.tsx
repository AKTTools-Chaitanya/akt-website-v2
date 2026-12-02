import Link from 'next/link';
import type { Product } from '@/lib/types';
import { ProductCard, type Badge } from './ProductCard';

/**
 * Horizontal, snap-scrolling rail of product cards — reproduces the New App shelf (ProductsSection +
 * SectionHeader): an optional eyebrow, the title at `h2` (Lato bold), and a "View All →" link in INK
 * (navigation is ink; red is reserved for actions). The rail bleeds to the right edge.
 */
export function ProductRail({
  title,
  eyebrow,
  products,
  viewAllHref,
  getBadge,
}: {
  title: string;
  eyebrow?: string;
  products?: Product[];
  viewAllHref?: string;
  getBadge?: (p: Product, i: number) => Badge | undefined;
}) {
  if (!products?.length) return null;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <div className="text-eyebrow font-bold uppercase text-ink-soft">{eyebrow}</div>}
          <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">{title}</h2>
        </div>
        {viewAllHref && (
          <Link href={viewAllHref} className="inline-flex shrink-0 items-center gap-1 pb-1 text-[13px] font-bold text-ink transition hover:text-brand">
            View All
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
      </div>

      <div className="scrollbar-hide mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
        {products.map((p, i) => (
          <div key={String(p.pro_id)} className="w-[44%] shrink-0 snap-start sm:w-[210px]">
            <ProductCard p={p} badge={getBadge?.(p, i)} listName={title} />
          </div>
        ))}
      </div>
    </section>
  );
}
