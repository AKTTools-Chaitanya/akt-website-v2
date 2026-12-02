import type { Metadata } from 'next';
import { CatalogView } from '@/components/CatalogView';
import { CatalogError } from '@/components/CatalogError';
import { appSearch, SearchUnavailableError } from '@/lib/app-search';
import { parseCatalogParams } from '@/lib/query';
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
