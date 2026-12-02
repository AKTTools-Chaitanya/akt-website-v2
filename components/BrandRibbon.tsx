import Image from 'next/image';
import Link from 'next/link';
import { mediaUrl } from '@/lib/media';
import { brandUrl } from '@/lib/config';
import type { HomeBrand } from '@/lib/types';

/**
 * Popular brands — the New App BrandsSection: the SAME tile family and size as Shop by Category,
 * logo-first, in a single scrolling row with an "All brands →" (View all) link. Flat, ink link.
 */
export function BrandRibbon({
  brands,
  title = 'Popular brands',
  seeAllHref = '/search',
}: {
  brands?: HomeBrand[];
  title?: string;
  seeAllHref?: string;
}) {
  if (!brands?.length) return null;
  return (
    <section className="mt-10 sm:mt-12">
      <div className="container-x mb-4 flex items-end justify-between gap-3">
        <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">{title}</h2>
        <Link href={seeAllHref} className="inline-flex shrink-0 items-center gap-1 pb-1 text-[13px] font-bold text-ink transition hover:text-brand">
          View all
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      </div>

      <div className="scrollbar-hide container-x flex gap-3 overflow-x-auto pb-1 sm:gap-4">
        {brands.map((b) => {
          const img = mediaUrl(b.brand_image_path, b.brand_image);
          return (
            <Link key={String(b.brand_id)} href={brandUrl(b.slug)} className="group flex w-[80px] shrink-0 flex-col items-center gap-1.5 sm:w-[100px] lg:w-[112px]">
              <div className="relative aspect-square w-full overflow-hidden rounded-[16px] border border-surface-border bg-surface">
                {img ? (
                  <Image src={img} alt={b.brand_name} fill sizes="112px" className="object-contain p-2.5 transition duration-200 group-hover:scale-[1.04]" />
                ) : (
                  <div className="flex h-full items-center justify-center px-1 text-center text-[11px] font-bold text-ink">{b.brand_name}</div>
                )}
              </div>
              <span className="line-clamp-2 text-center text-[11.5px] leading-[14px] text-ink">{b.brand_name}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
