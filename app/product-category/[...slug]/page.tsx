import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogView } from '@/components/CatalogView';
import { CatalogError } from '@/components/CatalogError';
import { JsonLd } from '@/components/JsonLd';
import { resolveListing, withSubcategoryImages, type ResolvedListing } from '@/lib/catalog';
import { appSearch, SearchUnavailableError } from '@/lib/app-search';
import { parseCatalogParams, hasActiveRefinement } from '@/lib/query';
import { buildMetadata, breadcrumbSchema, itemListSchema } from '@/lib/seo';
import { seoOverride } from '@/lib/seo-overrides';
import { productUrl } from '@/lib/config';
import type { SearchResult } from '@/lib/search';

type SP = Record<string, string | string[] | undefined>;
type Params = { params: { slug: string[] }; searchParams: SP };

/** A real, non-stuffed description — the CMS one where it exists, otherwise a single factual line. */
function listingDescription(l: ResolvedListing): string {
  if (l.seoDescription) return l.seoDescription;
  return `Shop ${l.name} at AKTTOOLS (Akinfo Tools) — genuine mobile and laptop repair tools and spare parts, with GST invoice and all-inclusive pricing, dispatched across India.`;
}

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const listing = await resolveListing(params.slug);
  if (!listing) return { title: 'Not found', robots: { index: false, follow: false } };
  // Canonical = the parent-qualified path, regardless of which URL was visited, so a bare
  // single-segment variant (e.g. /product-category/microscope) consolidates to the canonical
  // /product-category/<cat>/<subcat> instead of competing as duplicate content.
  const path = listing.canonicalPath;
  const refined = hasActiveRefinement(parseCatalogParams(searchParams));
  const override = seoOverride(path); // Phase-5 hand-written title/description for priority pages
  // Canonical ALWAYS points at the clean category URL so refined variants consolidate to it; any
  // refinement (brand/category/in-stock/sort/page>1) is noindex,follow, keeping thousands of low-value
  // filter permutations out of Google while links are still crawled through to products.
  return buildMetadata({
    title: override?.title || listing.seoTitle || listing.name,
    description: override?.description || listingDescription(listing),
    path,
    noindex: refined,
  });
}

export default async function CategoryPage({ params, searchParams }: Params) {
  const listing = await resolveListing(params.slug);
  if (!listing) notFound();

  const p = parseCatalogParams(searchParams);
  // Filter/sort/pagination links hang off the canonical path so refinements stay on the canonical URL.
  const basePath = listing.canonicalPath;
  const isBrand = listing.kind === 'brand';

  // Enrich the subcategory rail with thumbnails from the existing POST api-category-subcategories
  // endpoint. If it yields nothing, the rail falls back to icon tiles AND we log it — an image-less
  // rail is never silently treated as the intended result (per the G3.3 brief's clarification 3).
  let subNav = listing.subNav;
  if (subNav) {
    const enriched = await withSubcategoryImages(subNav);
    subNav = enriched.subNav;
    if (!enriched.hadImages) {
      console.warn(
        `[catalog] subcategory images unavailable for category ${subNav.categoryId} (${subNav.categoryName}) — rail renders without thumbnails`,
      );
    }
  }

  let result: SearchResult;
  try {
    result = await appSearch({
      q: p.q,
      page: p.page,
      brands: p.brands,
      categories: p.categories,
      instock: p.instock,
      sort: p.sort,
      // Pin the listing to the shared index by id (brand → brand_id, category → cat_id, sub → scat_id).
      catId: listing.catId,
      scatId: listing.scatId,
      brandId: listing.brandId,
    });
  } catch (err) {
    if (err instanceof SearchUnavailableError) return <CatalogError heading={listing.name} />;
    throw err;
  }

  // Structured data on the clean (indexable) listing only — refined/filtered variants are noindex and
  // consolidate to the canonical, so they don't repeat the ItemList. Breadcrumb mirrors the visible trail.
  const refined = hasActiveRefinement(p);
  const jsonLd = refined
    ? []
    : [
        breadcrumbSchema(listing.crumbs.map((c) => ({ name: c.label, url: c.href }))),
        itemListSchema(
          result.hits.map((h) => ({ name: h.pro_name, url: productUrl(h.pro_url) })),
          { name: listing.name },
        ),
      ];

  return (
    <>
      {jsonLd.length > 0 && <JsonLd data={jsonLd} />}
      <CatalogView
        heading={listing.name}
        description={seoOverride(basePath)?.intro || seoOverride(basePath)?.description || listingDescription(listing)}
        crumbs={listing.crumbs}
        subNav={subNav}
        noteWithin={listing.noteWithin}
        result={result}
        basePath={basePath}
        params={p}
        // A brand listing fixes the brand → surface Category as the refinement; a category listing fixes
        // the category → surface Brand. (api-app-search's category facet is the PARENT category, useful
        // only on a brand page, never on a category page where the customer is already inside it.)
        showBrandFacet={!isBrand}
        showCategoryFacet={isBrand}
      />
    </>
  );
}
