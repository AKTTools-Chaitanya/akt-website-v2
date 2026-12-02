import Image from 'next/image';
import Link from 'next/link';
import { mediaUrl } from '@/lib/media';
import { categoryUrl } from '@/lib/config';
import type { HomeCategory } from '@/lib/types';

/**
 * Shop by category — a SINGLE horizontal row of small photo-plate tiles that scrolls, with an
 * "All categories →" (View All) link in the heading. Small tiles, like the New App; the row bleeds
 * to the right edge. Flat (no shadow), ink link.
 */
export function CategoryShowcase({
  categories,
  title = 'Shop by category',
  seeAllHref = '/search',
}: {
  categories?: HomeCategory[];
  title?: string;
  seeAllHref?: string;
}) {
  if (!categories?.length) return null;

  return (
    <section id="categories" className="mt-10 sm:mt-12">
      <div className="container-x mb-4 flex items-end justify-between gap-3">
        <div>
          <div className="text-eyebrow font-bold uppercase text-ink-soft">Shop</div>
          <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">{title}</h2>
        </div>
        <Link href={seeAllHref} className="inline-flex shrink-0 items-center gap-1 pb-1 text-[13px] font-bold text-ink transition hover:text-brand">
          View all
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      </div>

      <div className="scrollbar-hide container-x flex gap-3 overflow-x-auto pb-1 sm:gap-4">
        {categories.map((c) => {
          const img = mediaUrl(c.image_path, c.image);
          return (
            <Link key={String(c.id)} href={categoryUrl(c.slug)} className="group flex w-[80px] shrink-0 flex-col items-center gap-1.5 sm:w-[100px] lg:w-[112px]">
              <div className="relative aspect-square w-full overflow-hidden rounded-[16px] border border-surface-border bg-surface">
                {img ? (
                  <Image src={img} alt={c.title} fill sizes="100px" className="object-contain p-2 transition duration-200 group-hover:scale-[1.04]" />
                ) : (
                  <div className="flex h-full items-center justify-center px-1 text-center text-[11px] font-bold text-ink">{c.title}</div>
                )}
              </div>
              <span className="line-clamp-2 text-center text-[11.5px] leading-[14px] text-ink">{c.title}</span>
            </Link>
          );
        })}

        {/* "More" tile at the end of the row. */}
        <Link href={seeAllHref} className="group flex w-[80px] shrink-0 flex-col items-center gap-1.5 sm:w-[100px] lg:w-[112px]">
          <div className="flex aspect-square w-full items-center justify-center rounded-[16px] bg-surface-alt transition group-hover:bg-surface-strong">
            <svg className="h-6 w-6 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
          </div>
          <span className="text-center text-[11.5px] leading-[14px] text-ink">More</span>
        </Link>
      </div>
    </section>
  );
}
