import Link from 'next/link';
import { FilterSheet } from './FilterSheet';
import { catalogHref, toggleBrand, toggleCategory, CLEARED_FILTERS, type CatalogParams } from '@/lib/query';

/**
 * The listing filter row — Filters (opens the sheet) + In-stock toggle + top brand/category chips +
 * Clear. One horizontally-scrollable row. Rendered twice by CatalogView: a full-width PINNED bar on
 * mobile (so it stays put while the grid scrolls, like the New App) and an in-column row on desktop.
 */
export function FilterBar({
  basePath,
  params,
  brandEntries,
  catEntries,
  showBrandFacet,
  showCategoryFacet,
  filtersActive,
  className = '',
}: {
  basePath: string;
  params: CatalogParams;
  brandEntries: [string, number][];
  catEntries: [string, number][];
  showBrandFacet: boolean;
  showCategoryFacet: boolean;
  filtersActive: boolean;
  className?: string;
}) {
  const chip = (on: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? 'border-brand bg-brand/10 text-brand-700' : 'border-surface-border bg-surface text-ink hover:border-ink'
    }`;

  return (
    <div className={`scrollbar-hide flex items-center gap-2 overflow-x-auto ${className}`}>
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
        catEntries.slice(0, 6).map(([name]) => (
          // Category chips carry no count, matching the New App (brand chips keep theirs).
          <Link key={name} href={catalogHref(basePath, toggleCategory(params, name), {})} className={chip(params.categories.includes(name))}>
            {name}
          </Link>
        ))}
      {filtersActive && (
        <Link href={catalogHref(basePath, params, CLEARED_FILTERS)} className="shrink-0 whitespace-nowrap px-2 text-[13px] font-semibold text-brand-700 hover:underline">
          Clear
        </Link>
      )}
    </div>
  );
}
