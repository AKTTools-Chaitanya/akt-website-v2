import Link from 'next/link';
import type { SubNav } from '@/lib/catalog';

/**
 * Horizontal subcategory chip rail — the responsive web equivalent of the New App's left subcategory
 * rail. Shown on a category page (its subcategories) and a subcategory page (the parent's siblings,
 * current one highlighted). Scrolls horizontally on narrow screens, wraps naturally with room on wide.
 * Every chip is a real scat_id-filtered destination (a correct listing, never a faked filter).
 */
export function SubcategoryRail({ subNav }: { subNav: SubNav }) {
  const chip =
    'inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ';
  const on = 'border-brand bg-brand text-white';
  const off = 'border-surface-border bg-surface text-ink-soft hover:border-brand hover:text-brand';

  return (
    <nav aria-label={`${subNav.categoryName} subcategories`} className="scrollbar-hide -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
      <Link href={subNav.allHref} aria-current={subNav.activeSlug ? undefined : 'page'} className={chip + (subNav.activeSlug ? off : on)}>
        All {subNav.categoryName}
      </Link>
      {subNav.items.map((s) => {
        const active = s.slug === subNav.activeSlug;
        return (
          <Link key={s.slug} href={s.href} aria-current={active ? 'page' : undefined} className={chip + (active ? on : off)}>
            {s.name}
          </Link>
        );
      })}
    </nav>
  );
}
