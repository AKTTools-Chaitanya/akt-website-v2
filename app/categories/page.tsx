import type { Metadata } from 'next';
import Link from 'next/link';
import { getCategoriesMeta, getBrands } from '@/lib/catalog';
import { categoryUrl, brandUrl } from '@/lib/config';
import { buildMetadata } from '@/lib/seo';

/**
 * Category directory (ED-1 fix) — the browse hub for "All categories" / "Browse parts". The shared
 * search endpoint has no unfiltered placeholder search, so an empty-query product grid is impossible;
 * the correct destination for a browse intent is a directory of categories (each links to a working
 * pinned category page) plus brands. Reuses the existing `api-categories` / `api-brands`; no new
 * backend, no DB. Server-rendered and SEO-friendly.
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

  return (
    <div className="container-x py-8">
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">All Categories</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
        Browse the full range of mobile &amp; laptop repair tools and genuine spare parts.
      </p>

      {cats.length > 0 ? (
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {cats.map((c) => (
            <li key={String(c.cat_id)}>
              <Link
                href={categoryUrl(c.slug)}
                className="flex h-full items-center rounded-card border border-surface-border bg-surface px-4 py-3.5 text-sm font-medium text-ink transition hover:border-brand hover:text-brand"
              >
                {c.cat_name}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Categories are being refreshed — please try again shortly.</p>
      )}

      {brands.length > 0 && (
        <>
          <h2 id="brands" className="mt-12 font-display text-xl font-bold tracking-[-0.01em] text-ink">
            Shop by Brand
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {brands.map((b) => (
              <li key={String(b.brand_id)}>
                <Link
                  href={brandUrl(b.slug)}
                  className="flex h-full items-center rounded-card border border-surface-border bg-surface px-4 py-3.5 text-sm font-medium text-ink transition hover:border-brand hover:text-brand"
                >
                  {b.brand_name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
