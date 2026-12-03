import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { getCategoriesMeta, getBrands } from '@/lib/catalog';
import { categoryUrl, brandUrl } from '@/lib/config';
import { mediaUrl } from '@/lib/media';
import { buildMetadata } from '@/lib/seo';

/**
 * All Categories — the browse hub, rebuilt to the established AKT experience: a grid of category
 * PHOTO tiles (not a flat text list), in merchandiser order, each opening its category page (which
 * carries the subcategory sidebar). Mirrors the New App's Categories screen and the website's
 * "All Categories". Below it, "Shop by Brand" as the same photo-tile treatment. Reuses the existing
 * `api-categories` / `api-brands` (no new backend); server-rendered and SEO-friendly.
 */
export const revalidate = 600;

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'All Categories',
    description: 'Browse every category of mobile & laptop repair tools and genuine spare parts, plus top brands, at AKTTOOLS.',
    path: '/categories',
  });
}

/** A photo-plate tile — the shared category/brand visual language (CategoryShowcase/CategoryStrip). */
function Tile({ href, label, image }: { href: string; label: string; image: string }) {
  return (
    <Link href={href} className="group flex flex-col">
      <div className="relative aspect-square overflow-hidden rounded-2xl border border-surface-border bg-surface transition group-hover:shadow-hover">
        {image ? (
          <Image
            src={image}
            alt={label}
            fill
            sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 200px"
            className="object-contain p-3 transition duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-sm font-bold text-ink">{label}</div>
        )}
      </div>
      <span className="mt-2 line-clamp-2 text-center text-[13px] font-medium leading-tight text-ink group-hover:text-brand">
        {label}
      </span>
    </Link>
  );
}

export default async function CategoriesPage() {
  const [cats, brands] = await Promise.all([getCategoriesMeta(), getBrands()]);

  return (
    <div className="container-x py-8">
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">All Categories</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
        Browse the full range of mobile &amp; laptop repair tools and genuine spare parts.
      </p>

      {cats.length > 0 ? (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {cats.map((c) => (
            <Tile key={String(c.cat_id)} href={categoryUrl(c.slug)} label={c.cat_name} image={c.image ?? ''} />
          ))}
        </div>
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Categories are being refreshed — please try again shortly.</p>
      )}

      {brands.length > 0 && (
        <>
          <h2 id="brands" className="mt-12 font-display text-xl font-bold tracking-[-0.01em] text-ink">
            Shop by Brand
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {brands.map((b) => (
              <Tile
                key={String(b.brand_id)}
                href={brandUrl(b.slug)}
                label={b.brand_name}
                image={mediaUrl(b.brand_image_path, b.brand_image)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
