import Image from 'next/image';
import Link from 'next/link';
import type { SubNav, SubNavItem } from '@/lib/catalog';

/**
 * Subcategory navigation — the responsive web form of the established AKT experience: the "left
 * subcategory sidebar with images" that both the New App (CategoryBrowseScreen's rail) and the live
 * website (the `<aside>Subcategories` column) use beside the product grid.
 *
 *   - Desktop (≥lg): `SubcategorySidebar` — a vertical list in the left column, "All of <category>"
 *     first, each row = thumbnail + name, the current one highlighted (red bar + weight), scrollable.
 *   - Mobile/tablet (<lg): `SubcategoryRailMobile` — a horizontal, swipeable row of image tiles, the
 *     same links and active state, so mobile and desktop are the SAME functional experience.
 *
 * Every link is a real scat_id-filtered canonical destination (`/product-category/<cat>/<subcat>`),
 * never a faked filter. Ordering is the authoritative merchandiser order from the relationship tree;
 * images are merged in by scat_id (see lib/catalog withSubcategoryImages).
 */

function Thumb({ item, size }: { item: Pick<SubNavItem, 'name' | 'image'>; size: number }) {
  return item.image ? (
    <Image
      src={item.image}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className="h-full w-full object-contain p-1"
    />
  ) : (
    <svg className="h-1/2 w-1/2 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20.6 13.3 13.3 20.6a1.9 1.9 0 0 1-2.7 0l-7-7a1.9 1.9 0 0 1-.6-1.4V5a2 2 0 0 1 2-2h7.2c.5 0 1 .2 1.4.6l7 7a1.9 1.9 0 0 1 .6 2.7Z" />
      <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

// ─── Desktop: vertical sidebar ───────────────────────────────────────────────────────────────────
export function SubcategorySidebar({ subNav }: { subNav: SubNav }) {
  const rowBase =
    'group relative flex items-center gap-2.5 rounded-lg py-2 pl-2.5 pr-2 text-left text-[13px] transition';
  const on = 'bg-surface-strong font-bold text-ink';
  const off = 'font-medium text-ink-soft hover:bg-surface-alt hover:text-ink';
  const tile = 'flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-surface-border bg-surface';

  return (
    <nav aria-label={`${subNav.categoryName} subcategories`}>
      <h2 className="px-1 text-sm font-semibold text-ink">Browse {subNav.categoryName}</h2>
      <ul className="mt-2 max-h-[70vh] space-y-0.5 overflow-y-auto pr-1">
        <li>
          <Link href={subNav.allHref} aria-current={subNav.activeSlug ? undefined : 'page'} className={`${rowBase} ${subNav.activeSlug ? off : on}`}>
            {!subNav.activeSlug && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-brand" aria-hidden />}
            <span className={tile}>
              <svg className="h-4 w-4 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
            </span>
            <span className="flex-1">All {subNav.categoryName}</span>
          </Link>
        </li>
        {subNav.items.map((s) => {
          const active = s.slug === subNav.activeSlug;
          return (
            <li key={s.slug}>
              <Link href={s.href} aria-current={active ? 'page' : undefined} className={`${rowBase} ${active ? on : off}`}>
                {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-brand" aria-hidden />}
                <span className={tile}><Thumb item={s} size={36} /></span>
                <span className="flex-1 leading-tight">{s.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// ─── Mobile / tablet: horizontal image rail ───────────────────────────────────────────────────────
export function SubcategoryRailMobile({ subNav, className = '' }: { subNav: SubNav; className?: string }) {
  const tileBase = 'group flex w-[72px] shrink-0 flex-col items-center gap-1.5';
  const plate = 'relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border bg-surface transition';

  return (
    <nav aria-label={`${subNav.categoryName} subcategories`} className={`scrollbar-hide flex gap-3 overflow-x-auto pb-1 ${className}`}>
      <Link href={subNav.allHref} aria-current={subNav.activeSlug ? undefined : 'page'} className={tileBase}>
        <span className={`${plate} ${subNav.activeSlug ? 'border-surface-border' : 'border-brand ring-1 ring-brand'}`}>
          <svg className="h-6 w-6 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
        </span>
        <span className={`line-clamp-2 text-center text-[11px] leading-[13px] ${subNav.activeSlug ? 'text-ink-soft' : 'font-bold text-ink'}`}>All</span>
      </Link>
      {subNav.items.map((s) => {
        const active = s.slug === subNav.activeSlug;
        return (
          <Link key={s.slug} href={s.href} aria-current={active ? 'page' : undefined} className={tileBase}>
            <span className={`${plate} ${active ? 'border-brand ring-1 ring-brand' : 'border-surface-border group-hover:shadow-hover'}`}>
              <Thumb item={s} size={60} />
            </span>
            <span className={`line-clamp-2 text-center text-[11px] leading-[13px] ${active ? 'font-bold text-brand' : 'text-ink'}`}>{s.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
