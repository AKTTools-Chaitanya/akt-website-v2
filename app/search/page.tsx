import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CatalogView } from '@/components/CatalogView';
import { CatalogError } from '@/components/CatalogError';
import { NoResults } from '@/components/NoResults';
import { appSearch, SearchUnavailableError } from '@/lib/app-search';
import { parseCatalogParams, isEmptyBrowse } from '@/lib/query';
import type { SearchResult } from '@/lib/search';

type SP = Record<string, string | string[] | undefined>;

export function generateMetadata({ searchParams }: { searchParams: SP }): Metadata {
  const q = (Array.isArray(searchParams.q) ? searchParams.q[0] : searchParams.q) || '';
  // Search result pages are deliberately NOT indexed — they are infinite low-value query/filter
  // permutations. Links on them are still followed so products/categories stay discoverable.
  return { title: q ? `Search: ${q}` : 'Search', robots: { index: false, follow: true } };
}

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const params = parseCatalogParams(searchParams);

  // ED-1 guard: the shared search endpoint has no unfiltered placeholder search, so an empty browse
  // can only ever render "No products found". Redirect any such intent (incl. sort-only links) to
  // the category directory — a real destination.
  if (isEmptyBrowse(params)) redirect('/categories');

  const heading = params.q ? `Results for “${params.q}”` : 'All products';

  let result: SearchResult;
  try {
    result = await appSearch({
      q: params.q,
      page: params.page,
      brands: params.brands,
      categories: params.categories,
      instock: params.instock,
      sort: params.sort,
    });
  } catch (err) {
    if (err instanceof SearchUnavailableError) return <CatalogError heading={heading} />;
    throw err;
  }

  // Nothing matched the words themselves (with a filter on, CatalogView offers to remove it).
  const filtered = params.brands.length > 0 || params.categories.length > 0 || params.instock;
  if (params.q && result.total === 0 && !filtered) return <NoResults q={params.q} />;

  return (
    <CatalogView
      heading={heading}
      result={result}
      basePath="/search"
      params={params}
      showBrandFacet
      showCategoryFacet
    />
  );
}
