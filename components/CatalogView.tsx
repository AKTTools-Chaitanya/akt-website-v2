import Link from 'next/link';
import { ProductGrid } from './ProductGrid';
import { Pagination } from './Pagination';
import { SortSelect } from './SortSelect';
import { FilterBar } from './FilterBar';
import { SubcategoryRail, SubcategoryChips } from './SubcategoryRail';
import { SetMobileTitle } from '@/lib/mobile-header';
import { catalogHref, CLEARED_FILTERS, type CatalogParams } from '@/lib/query';
import type { SearchResult } from '@/lib/search';
import type { Crumb, SubNav } from '@/lib/catalog';

/** Shared body for both /search and /product-category/* — grid + facets + sort + pagination.
 *  ONE responsive implementation: desktop shows a left filter sidebar; below lg the same filters move
 *  into a bottom-sheet (FilterSheet) behind a "Filters" button so products are not pushed down the page.
 *  Only the four api-app-search dimensions are surfaced: brand, category, in-stock and sort. */
export function CatalogView({
  heading,
  description,
  crumbs,
  subNav,
  noteWithin,
  result,
  basePath,
  params,
  showBrandFacet = true,
  showCategoryFacet = false,
}: {
  heading: string;
  description?: string;
  crumbs?: Crumb[];
  subNav?: SubNav;
  noteWithin?: string;
  result: SearchResult;
  basePath: string;
  params: CatalogParams;
  showBrandFacet?: boolean;
  showCategoryFacet?: boolean;
}) {
  const brandDist = result.facets.brand_name ?? {};
  const brandEntries = Object.entries(brandDist).sort((a, b) => b[1] - a[1]);
  const catDist = result.facets.cat_name ?? {};
  const catEntries = Object.entries(catDist).sort((a, b) => b[1] - a[1]);
  const filtersActive = params.brands.length > 0 || params.categories.length > 0 || params.instock;

  return (
    <div className="container-x py-4 sm:py-6">
      {crumbs && crumbs.length > 0 && (
        <nav className="mb-3 hidden flex-wrap items-center gap-1.5 text-xs text-ink-muted sm:flex" aria-label="Breadcrumb">
          {crumbs.map((c, i) => (
            <span key={c.href} className="flex items-center gap-1.5">
              {i > 0 && <span>/</span>}
              {i === crumbs.length - 1 ? (
                <span className="text-ink-soft">{c.label}</span>
              ) : (
                <Link href={c.href} className="hover:text-brand-700">
                  {c.label}
                </Link>
              )}
            </span>
          ))}
        </nav>
      )}

      {/* The heading moves into the mobile app-bar (SetMobileTitle); on desktop it stays on the page. */}
      <SetMobileTitle title={heading} />
      <h1 className="hidden text-xl font-semibold tracking-tight sm:block sm:text-2xl">{heading}</h1>

      {/* Honest notice on a sub-subcategory page: results are the parent subcategory's (no sscat filter). */}
      {noteWithin && (
        <p className="mt-3 rounded-lg border border-surface-border bg-surface-alt px-3.5 py-2 text-[13px] text-ink-soft">
          {noteWithin}
        </p>
      )}

      {/* MOBILE: the filter row is PINNED full-width right below the sticky header (like the app), so
          it stays put while the grid scrolls. Desktop keeps its filter row inside the results column. */}
      <FilterBar
        className="sticky top-[var(--app-header-h,116px)] z-30 -mx-4 border-b border-surface-border bg-surface/95 px-4 py-2 backdrop-blur sm:hidden"
        basePath={basePath}
        params={params}
        brandEntries={brandEntries}
        catEntries={catEntries}
        showBrandFacet={showBrandFacet}
        showCategoryFacet={showCategoryFacet}
        filtersActive={filtersActive}
      />

      {/* Mobile/tablet (<lg): a horizontal subcategory chip strip ABOVE a full-width grid, so product
          cards get the whole width (readable names/prices) instead of sharing it with a left rail. */}
      {subNav && <SubcategoryChips subNav={subNav} className="mt-3 lg:hidden" />}

      <div className={`mt-4 sm:mt-5 ${subNav ? 'lg:grid lg:grid-cols-[260px_1fr] lg:gap-8' : ''}`}>
        {/* Desktop (≥lg) only: the established AKT subcategory image rail — a single-column list beside
            the grid, pinned and independently scrollable (like the New App). Hidden on mobile/tablet,
            where the chip strip above replaces it so the grid is never squeezed. */}
        {subNav && (
          <aside className="scrollbar-hide hidden self-start lg:sticky lg:top-[128px] lg:block lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto">
            <SubcategoryRail subNav={subNav} />
          </aside>
        )}

        {/* Results */}
        <div className="min-w-0">
          {/* Desktop filter row (mobile uses the pinned bar above). */}
          <FilterBar
            className="mb-3 hidden pb-1 sm:flex"
            basePath={basePath}
            params={params}
            brandEntries={brandEntries}
            catEntries={catEntries}
            showBrandFacet={showBrandFacet}
            showCategoryFacet={showCategoryFacet}
            filtersActive={filtersActive}
          />

          {/* Product count + sort — one row, like the app. */}
          <div className="mb-4 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-muted">
              {result.total.toLocaleString('en-IN')} {result.total === 1 ? 'product' : 'products'}
            </span>
            <SortSelect basePath={basePath} params={params} />
          </div>

          {result.hits.length > 0 ? (
            <ProductGrid products={result.hits} listName={heading} />
          ) : (
            <div className="rounded-card border border-surface-border bg-surface py-20 text-center">
              <p className="text-ink-soft">No products found.</p>
              {filtersActive && (
                <Link
                  href={catalogHref(basePath, params, CLEARED_FILTERS)}
                  className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline"
                >
                  Clear filters
                </Link>
              )}
            </div>
          )}

          <Pagination basePath={basePath} params={params} totalPages={result.totalPages} />
        </div>
      </div>

      {/* SEO / descriptive copy lives at the BOTTOM of the page only (same approach as the home) —
          never between the heading and the products. */}
      {description && (
        <p className="mt-10 border-t border-surface-border pt-6 text-[12.5px] leading-relaxed text-ink-muted">
          {description}
        </p>
      )}
    </div>
  );
}
