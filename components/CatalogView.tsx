import Link from 'next/link';
import { ProductGrid } from './ProductGrid';
import { Pagination } from './Pagination';
import { SortSelect } from './SortSelect';
import { FilterBar } from './FilterBar';
import { SubcategoryRail } from './SubcategoryRail';
import { SubcategorySheet } from './SubcategorySheet';
import { uiCards } from '@/lib/theme';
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

      <div className={`mt-4 sm:mt-5 ${subNav ? '-mx-4 grid grid-cols-[88px_minmax(0,1fr)] gap-2 pr-4 sm:mx-0 sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-3 sm:pr-0 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8' : ''}`}>
        {/* The left subcategory rail at EVERY width — the New App CategoryBrowseScreen model: an 88px
            image rail on phones (RAIL_WIDTH), a wider labelled list on desktop, with the product grid to
            its right. The rail is PINNED and INDEPENDENTLY SCROLLABLE — it stays beside the grid and
            scrolls on its own (max-height between the sticky filter row and the bottom tab bar) while the
            product grid scrolls with the page, exactly like the app's two separate lists. */}
        {subNav && (
          <aside className="scrollbar-hide sticky self-start overflow-y-auto bg-surface-alt px-0.5 py-1 top-[calc(var(--app-header-h,116px)+2.75rem)] max-h-[calc(100dvh-var(--app-header-h,116px)-2.75rem-3.75rem)] lg:top-[128px] lg:max-h-[calc(100vh-9rem)] lg:bg-transparent lg:px-0 lg:py-0">
            <SubcategoryRail subNav={subNav} />
            {uiCards && <SubcategorySheet subNav={subNav} />}
          </aside>
        )}

        {/* Results */}
        <div className="min-w-0">
          {/* Phones have no title bar on listings, so name the page here (the h1 above is desktop-only). */}
          {uiCards && <p className="ui-listing-title sm:hidden">{heading}</p>}
          {/* Desktop: the filter chips + product count + sort are PINNED under the header, so they stay
              reachable while the long grid scrolls (previously they scrolled away — you had to go back
              to the top to filter or re-sort). `--app-header-h` tracks the real header height at every
              width, so the bar always sits flush beneath it. Below sm the container is static and the
              mobile pinned FilterBar above owns filtering — mobile is unchanged. z-20 keeps it under the
              header (z-40) and above the grid; the Filters sheet (z-[60]) still opens over everything. */}
          <div className="sm:sticky sm:top-[var(--app-header-h,116px)] sm:z-20 sm:border-b sm:border-surface-border sm:bg-surface sm:pb-2.5 sm:pt-1">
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
            <div className="mb-4 flex items-center justify-between gap-3 sm:mb-0">
              <span className="text-sm text-ink-muted">
                {/* The shared Meili index caps totals at 1,000 (maxTotalHits), so a larger catalogue
                    reads as "1,000+" rather than a wrong exact number — exactly as the New App does. */}
                {result.total >= 1000 ? '1,000+' : result.total.toLocaleString('en-IN')} {result.total === 1 ? 'product' : 'products'}
              </span>
              <SortSelect basePath={basePath} params={params} />
            </div>
          </div>

          <div className="sm:mt-4">
            {result.hits.length > 0 ? (
              <ProductGrid products={result.hits} listName={heading} />
            ) : (
              <div className="rounded-card border border-surface-border bg-surface py-20 text-center">
                {/* New App ListingScreen empty state — a warmer, contextual message, not a flat
                    "No products found." so the web doesn't read as a colder, different product. */}
                <p className="text-[15px] font-semibold text-ink">Nothing here right now</p>
                <p className="mt-1 text-sm text-ink-soft">{filtersActive ? 'Try removing a filter.' : 'This selection has no products at the moment.'}</p>
                {filtersActive && (
                  <Link
                    href={catalogHref(basePath, params, CLEARED_FILTERS)}
                    className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline"
                  >
                    Clear filters
                  </Link>
                )}
              </div>
            )}

            <Pagination basePath={basePath} params={params} totalPages={result.totalPages} />
          </div>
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
