import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogView } from '@/components/CatalogView';
import { CatalogError } from '@/components/CatalogError';
import { resolveListing } from '@/lib/catalog';
import { appSearch, SearchUnavailableError } from '@/lib/app-search';
import { parseCatalogParams, hasActiveRefinement } from '@/lib/query';
import { config } from '@/lib/config';
import type { SearchResult } from '@/lib/search';

type SP = Record<string, string | string[] | undefined>;
type Params = { params: { slug: string[] }; searchParams: SP };

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const listing = await resolveListing(params.slug);
  if (!listing) return { title: 'Not found' };
  const path = '/product-category/' + params.slug.join('/');
  const refined = hasActiveRefinement(parseCatalogParams(searchParams));
  // Indexable only when the site is indexable AND the page is the clean category URL. Any refinement
  // (brand/category/in-stock/sort/page>1) is noindex,follow — this keeps thousands of low-value filter
  // permutations out of Google while links are still crawled through to products.
  const indexable = config.indexable && !refined;
  return {
    title: listing.seoTitle || listing.name,
    description: listing.seoDescription,
    // Canonical ALWAYS points at the clean category URL so refined variants consolidate to it.
    alternates: { canonical: `${config.siteUrl}${path}` },
    robots: { index: indexable, follow: true },
  };
}

export default async function CategoryPage({ params, searchParams }: Params) {
  const listing = await resolveListing(params.slug);
  if (!listing) notFound();

  const p = parseCatalogParams(searchParams);
  const basePath = '/product-category/' + params.slug.join('/');
  const isBrand = listing.kind === 'brand';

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

  return (
    <CatalogView
      heading={listing.name}
      crumbs={listing.crumbs}
      result={result}
      basePath={basePath}
      params={p}
      // A brand listing fixes the brand → surface Category as the refinement; a category listing fixes
      // the category → surface Brand. (api-app-search's category facet is the PARENT category, useful
      // only on a brand page, never on a category page where the customer is already inside it.)
      showBrandFacet={!isBrand}
      showCategoryFacet={isBrand}
    />
  );
}
