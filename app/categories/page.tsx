import type { Metadata } from 'next';
import { getCategoriesMeta, getBrands } from '@/lib/catalog';
import { categoryUrl, brandUrl } from '@/lib/config';
import { mediaUrl } from '@/lib/media';
import { buildMetadata } from '@/lib/seo';
import { CategoriesBrowse, type Tile } from '@/components/CategoriesBrowse';

/**
 * All Categories — the browse hub. Mirrors the New App: a photo-tile grid in merchandiser order, with
 * a Categories / Brands toggle on mobile. On desktop, categories only (Brands has its own page in the
 * top nav). Reuses `api-categories` / `api-brands`; no new backend.
 */
export const revalidate = 600;

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'All Categories',
    description: 'Browse every category of mobile & laptop repair tools and genuine spare parts, plus top brands, at AKTTOOLS.',
    path: '/categories',
  });
}

export default async function CategoriesPage() {
  const [cats, brands] = await Promise.all([getCategoriesMeta(), getBrands()]);

  const categoryTiles: Tile[] = cats.map((c) => ({
    id: String(c.cat_id),
    name: c.cat_name,
    slug: c.slug,
    image: c.image ?? '',
    href: categoryUrl(c.slug),
  }));
  const brandTiles: Tile[] = brands.map((b) => ({
    id: String(b.brand_id),
    name: b.brand_name,
    slug: b.slug,
    image: mediaUrl(b.brand_image_path, b.brand_image),
    href: brandUrl(b.slug),
  }));

  return (
    <div className="container-x py-8">
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">All Categories</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
        Browse the full range of mobile &amp; laptop repair tools and genuine spare parts.
      </p>

      {categoryTiles.length > 0 ? (
        <CategoriesBrowse categories={categoryTiles} brands={brandTiles} />
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Categories are being refreshed — please try again shortly.</p>
      )}
    </div>
  );
}
