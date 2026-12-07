import Image from 'next/image';
import Link from 'next/link';
import type { SubNav, SubNavItem } from '@/lib/catalog';

/**
 * Subcategory navigation — the responsive web form of the established AKT experience: the "left
 * subcategory rail with images" that both the New App (CategoryBrowseScreen's rail) and the live
 * website (the `<aside>Subcategories` column) use beside the product grid. ONE component, left
 * column at every width, two layouts by breakpoint:
 *
 *   - Mobile / tablet (<lg): a NARROW vertical rail — ~84px left column, "All" first, each item a
 *     centered image tile + 2-line name, the current one tinted with the red active bar. This is the
 *     app's own left rail, not a horizontal strip, so the grid stays beside it (no ~1500px push-down).
 *   - Desktop (≥lg): a SINGLE-column list — one subcategory per row (thumbnail + name, red active
 *     bar), the established website sidebar. The rail is pinned + independently scrollable (see the
 *     CatalogView <aside>), matching the New App where the rail scrolls on its own beside the grid.
 *
 * Every link is a real scat_id-filtered canonical destination (`/product-category/<cat>/<subcat>`),
 * never a faked filter. Ordering is the authoritative merchandiser order from the relationship tree;
 * images are merged in by scat_id (see lib/catalog withSubcategoryImages). `bg-brand/10` is the
 * active tint (there is no `bg-brand-tint` token).
 */

function Thumb({ item, size }: { item: Pick<SubNavItem, 'name' | 'image'>; size: number }) {
  return item.image ? (
    <Image
      src={item.image}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className="h-full w-full object-contain p-1.5"
    />
  ) : (
    <svg className="h-1/2 w-1/2 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20.6 13.3 13.3 20.6a1.9 1.9 0 0 1-2.7 0l-7-7a1.9 1.9 0 0 1-.6-1.4V5a2 2 0 0 1 2-2h7.2c.5 0 1 .2 1.4.6l7 7a1.9 1.9 0 0 1 .6 2.7Z" />
      <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg className="h-6 w-6 text-ink-soft lg:h-7 lg:w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

// One item — a narrow centered tile on mobile, a full-width row (thumb + name) on desktop. The red
// active bar (left) and tint are shared across both breakpoints.
const TILE =
  "group relative flex flex-col items-center gap-1.5 rounded-xl p-1.5 text-center transition hover:bg-surface-alt lg:flex-row lg:items-center lg:gap-2.5 lg:p-2 lg:pl-3 lg:text-left";
const TILE_ON =
  "bg-brand/10 before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-brand before:content-['']";
const PLATE =
  "flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-surface-alt lg:aspect-auto lg:h-10 lg:w-10 lg:shrink-0";
const LABEL = "line-clamp-2 text-[10.5px] leading-[13px] lg:flex-1 lg:text-[13px] lg:leading-tight";

/**
 * Mobile/tablet subcategory selector (<lg): a single horizontally-scrollable row of chips ("All" +
 * each subcategory), the current one tinted. This replaces the narrow 84px left image-rail on phones
 * (which squeezed the product grid into two cramped, truncated columns) — the grid now gets the full
 * width. The established left image-rail is kept for desktop (≥lg) via <SubcategoryRail> below.
 * Same authoritative data, ordering and canonical scat_id destinations as the rail.
 */
export function SubcategoryChips({ subNav, className = '' }: { subNav: SubNav; className?: string }) {
  const allActive = !subNav.activeSlug;
  const chip = (on: boolean) =>
    `inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? 'border-brand bg-brand/10 text-brand-700' : 'border-surface-border bg-surface text-ink-soft active:bg-surface-alt'
    }`;
  return (
    <nav aria-label={`${subNav.categoryName} subcategories`} className={`scrollbar-hide -mx-4 flex items-center gap-2 overflow-x-auto px-4 ${className}`}>
      <Link href={subNav.allHref} aria-current={allActive ? 'page' : undefined} className={chip(allActive)}>
        All
      </Link>
      {subNav.items.map((s) => (
        <Link key={s.slug} href={s.href} aria-current={s.slug === subNav.activeSlug ? 'page' : undefined} className={chip(s.slug === subNav.activeSlug)}>
          {s.name}
        </Link>
      ))}
    </nav>
  );
}

export function SubcategoryRail({ subNav }: { subNav: SubNav }) {
  const allActive = !subNav.activeSlug;
  return (
    <nav aria-label={`${subNav.categoryName} subcategories`}>
      <h2 className="mb-3 hidden px-1 text-sm font-semibold text-ink lg:block">Browse {subNav.categoryName}</h2>
      <ul className="flex flex-col gap-1.5 lg:gap-0.5">
        <li>
          <Link href={subNav.allHref} aria-current={allActive ? 'page' : undefined} className={`${TILE} ${allActive ? TILE_ON : ''}`}>
            <span className={`${PLATE} ${allActive ? 'ring-1 ring-brand' : ''}`}>
              <GridIcon />
            </span>
            <span className={`${LABEL} ${allActive ? 'font-bold text-brand-700' : 'font-medium text-ink-soft lg:text-ink'}`}>
              <span className="lg:hidden">All</span>
              <span className="hidden lg:inline">All {subNav.categoryName}</span>
            </span>
          </Link>
        </li>
        {subNav.items.map((s) => {
          const active = s.slug === subNav.activeSlug;
          return (
            <li key={s.slug}>
              <Link href={s.href} aria-current={active ? 'page' : undefined} className={`${TILE} ${active ? TILE_ON : ''}`}>
                <span className={`${PLATE} ${active ? 'ring-1 ring-brand' : ''}`}>
                  <Thumb item={s} size={72} />
                </span>
                <span className={`${LABEL} ${active ? 'font-bold text-brand-700' : 'font-medium text-ink-soft lg:text-ink'}`}>{s.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
