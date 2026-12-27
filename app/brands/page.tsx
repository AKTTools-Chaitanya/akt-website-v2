import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { getBrands } from '@/lib/catalog';
import { brandUrl, isListed } from '@/lib/config';
import { mediaUrl } from '@/lib/media';
import { buildMetadata } from '@/lib/seo';

/**
 * Shop by Brand — a dedicated page (the desktop top nav's "Shop by Brand" destination; on mobile the
 * Categories screen's Brands tab covers the same ground). A photo-tile grid of every brand, in the
 * merchandiser's order, each opening that brand's products. Reuses `api-brands`; no new backend.
 */
export const revalidate = 600;

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Shop by Brand',
    description: 'Shop genuine repair tools and spare parts by brand at AKTTOOLS (Akinfo Tools) — Mechanic, Sunshine, RELIFE, 2UUL, MaAnt, Quick and more.',
    path: '/brands',
  });
}

export default async function BrandsPage() {
  const brands = (await getBrands()).filter((b) => isListed(brandUrl(b.slug)));

  return (
    <div className="container-x py-8">
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">Shop by Brand</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
        {brands.length} brands — genuine tools and spare parts from the names professionals trust.
      </p>

      {brands.length > 0 ? (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {brands.map((b) => {
            const img = mediaUrl(b.brand_image_path, b.brand_image);
            return (
              <Link key={String(b.brand_id)} href={brandUrl(b.slug)} className="group flex flex-col">
                <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border border-surface-border bg-surface p-5 transition group-hover:shadow-hover">
                  {img ? (
                    <Image src={img} alt={b.brand_name} fill sizes="(max-width: 640px) 45vw, 200px" className="object-contain p-4 transition duration-300 group-hover:scale-[1.04]" />
                  ) : (
                    <span className="text-center text-sm font-bold text-ink">{b.brand_name}</span>
                  )}
                </div>
                <span className="mt-2 line-clamp-1 text-center text-[13px] font-medium text-ink group-hover:text-brand">{b.brand_name}</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Brands are being refreshed — please try again shortly.</p>
      )}
    </div>
  );
}
