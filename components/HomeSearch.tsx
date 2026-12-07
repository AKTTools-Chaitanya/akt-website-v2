import Link from 'next/link';

/**
 * Home's in-content search (mobile only), mirroring the New App's `HomeSearch` block: a prominent,
 * borderless search field on a soft warm ground at the top of the homepage, which opens the /search
 * screen (where the live input + autocomplete live). The mobile header carries NO search on Home
 * (lib/chrome: `/` → 'none'), so this is the single Home search control — no duplication.
 *
 * `sm:hidden` because the desktop header already has a persistent inline search. It is a real <Link>
 * to a crawlable route, so search stays discoverable and SEO-friendly, and browser back works.
 */
export function HomeSearch() {
  return (
    <div className="container-x pt-3 sm:hidden">
      <Link
        href="/search"
        aria-label="Search tools, parts or brands"
        className="flex h-12 w-full items-center gap-3 rounded-2xl bg-surface-alt px-4 text-[15px] text-ink-muted shadow-card transition active:bg-surface-strong"
      >
        <svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <span className="truncate">Search tools, parts or brands…</span>
      </Link>
    </div>
  );
}
