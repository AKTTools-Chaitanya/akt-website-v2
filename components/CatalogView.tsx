import Link from 'next/link';
import { ProductGrid } from './ProductGrid';
import { Pagination } from './Pagination';
import { SortSelect } from './SortSelect';
import { FilterSheet } from './FilterSheet';
import { SubcategoryRail } from './SubcategoryRail';
import { catalogHref, toggleBrand, toggleCategory, CLEARED_FILTERS, type CatalogParams } from '@/lib/query';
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

  const chip = (on: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? 'border-brand bg-brand/10 text-brand-700' : 'border-surface-border bg-surface text-ink hover:border-ink'
    }`;

  return (
    <div className="container-x py-6">
      {crumbs && crumbs.length > 0 && (
        <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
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

      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{heading}</h1>

      {/* Honest notice on a sub-subcategory page: results are the parent subcategory's (no sscat filter). */}
      {noteWithin && (
        <p className="mt-3 rounded-lg border border-surface-border bg-surface-alt px-3.5 py-2 text-[13px] text-ink-soft">
          {noteWithin}
        </p>
      )}

      <div className={`mt-5 ${subNav ? 'grid grid-cols-[84px_1fr] gap-3 lg:grid-cols-[260px_1fr] lg:gap-8' : ''}`}>
        {/* Left column at EVERY width: the established AKT subcategory rail (the app's own left rail).
            Mobile = a narrow vertical rail; desktop (≥lg) = a single-column list (one per row). The
            rail is PINNED and independently scrollable at all widths — it stays beside the grid and
            scrolls on its own (like the New App), rather than scrolling away with the page. The sticky
            top matches the sticky header height (≈133px mobile / ≈112px desktop); the max-height leaves
            room for the fixed bottom tab bar on mobile. Filters are a chip row + sheet in the results. */}
        {subNav && (
          <aside className="scrollbar-hide sticky top-[134px] z-30 self-start max-h-[calc(100dvh-13rem)] overflow-y-auto lg:top-[128px] lg:max-h-[calc(100vh-9rem)]">
            <SubcategoryRail subNav={subNav} />
          </aside>
        )}

        {/* Results */}
        <div className="min-w-0">
          {/* Filter chip row (all widths) — Filters opens the sheet; In stock + top brands toggle in place. */}
          <div className="scrollbar-hide mb-3 flex items-center gap-2 overflow-x-auto pb-1">
            <FilterSheet
              basePath={basePath}
              params={params}
              brandEntries={brandEntries}
              catEntries={catEntries}
              showBrandFacet={showBrandFacet}
              showCategoryFacet={showCategoryFacet}
            />
            <Link href={catalogHref(basePath, params, { instock: !params.instock, page: 1 })} aria-pressed={params.instock} className={chip(params.instock)}>
              In stock
            </Link>
            {showBrandFacet &&
              brandEntries.slice(0, 6).map(([name, count]) => (
                <Link key={name} href={catalogHref(basePath, toggleBrand(params, name), {})} className={chip(params.brands.includes(name))}>
                  {name} ({count})
                </Link>
              ))}
            {showCategoryFacet &&
              catEntries.slice(0, 6).map(([name, count]) => (
                <Link key={name} href={catalogHref(basePath, toggleCategory(params, name), {})} className={chip(params.categories.includes(name))}>
                  {name} ({count})
                </Link>
              ))}
            {filtersActive && (
              <Link href={catalogHref(basePath, params, CLEARED_FILTERS)} className="shrink-0 whitespace-nowrap px-2 text-[13px] font-semibold text-brand-700 hover:underline">
                Clear
              </Link>
            )}
          </div>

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
