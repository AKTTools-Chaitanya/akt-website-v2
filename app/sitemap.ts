import type { MetadataRoute } from 'next';
import { config, productUrl, categoryUrl, brandUrl, isListed } from '@/lib/config';
import { absoluteUrl } from '@/lib/seo';
import { getAllProductSlugs } from '@/lib/search';
import { getBrands, getCategoriesMeta, getCategoryNav } from '@/lib/catalog';
import { getAllGuides } from '@/lib/guide';
import { POLICY_LINKS } from '@/lib/legal';

// Built on request, for the reason given in app/feed.xml/route.ts.
export const dynamic = 'force-dynamic';

/**
 * Dynamic XML sitemap generated from live data (Meili product slugs + category/brand taxonomy).
 * Next serves it at /sitemap.xml. For a catalog this size it stays well under the 50k-URL limit;
 * if products exceed ~45k we'll split via generateSitemaps().
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const [slugs, cats, brands, nav, guides] = await Promise.all([
    getAllProductSlugs().catch(() => [] as string[]),
    getCategoriesMeta().catch(() => []),
    getBrands().catch(() => []),
    getCategoryNav().catch(() => []),
    getAllGuides().catch(() => []), // a few pages: never a reason to lose the whole sitemap
  ]);
  // Answer with an error, which Google retries, rather than a sitemap that has lost its pages.
  if (!slugs.length || !cats.length || !brands.length || !nav.length) throw new Error('Sitemap data unavailable');

  const staticPages: MetadataRoute.Sitemap = [
    { url: absoluteUrl('/'), lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: absoluteUrl('/categories'), lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    // /search is intentionally EXCLUDED — it is noindex,follow (infinite query/filter permutations).
    // Business information / policy pages (Phase 3).
    ...POLICY_LINKS.map((l) => ({ url: absoluteUrl(l.href), lastModified: now, changeFrequency: 'yearly' as const, priority: 0.3 })),
  ];

  const categoryPages: MetadataRoute.Sitemap = cats.filter((c) => isListed(categoryUrl(c.slug))).map((c) => ({
    url: absoluteUrl(categoryUrl(c.slug)),
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  // Subcategory pages at their canonical two-segment path (/product-category/<cat>/<subcat>).
  // Sub-subcategory pages are intentionally omitted until the `sscat_id` backend filter lands —
  // they currently resolve to the parent subcategory's product set, so they would be duplicates.
  const subcategoryPages: MetadataRoute.Sitemap = nav.flatMap((c) =>
    c.subcategories.map((s) => ({
      url: absoluteUrl(s.href),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  );

  const brandPages: MetadataRoute.Sitemap = brands.filter((b) => isListed(brandUrl(b.slug))).map((b) => ({
    url: absoluteUrl(brandUrl(b.slug)),
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.6,
  }));

  const productPages: MetadataRoute.Sitemap = slugs.map((slug) => ({
    url: absoluteUrl(productUrl(slug)),
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  const guidePages: MetadataRoute.Sitemap = guides.length
    ? ['/blog', ...guides.map((g) => g.href)].map((path) => ({ url: absoluteUrl(path), changeFrequency: 'monthly' as const, priority: 0.6 }))
    : [];

  return [...staticPages, ...categoryPages, ...subcategoryPages, ...brandPages, ...productPages, ...guidePages];
}
