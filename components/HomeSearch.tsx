import { SearchSheet } from './SearchSheet';

/**
 * Home's in-content search (mobile only), mirroring the New App's `HomeSearch` block: a prominent,
 * borderless search field on a soft warm ground at the top of the homepage. Tapping it opens the
 * keyboard-aware search sheet (live input + autocomplete). The mobile header carries NO search on
 * Home (lib/chrome: `/` → 'none'), so this is the single Home search control — no duplication.
 *
 * `sm:hidden` because the desktop header already has a persistent inline search. A bare <Link> to
 * /search cannot be used: /search redirects an empty query to /categories for SEO (see SearchSheet).
 */
export function HomeSearch() {
  return (
    <div className="container-x pt-3 sm:hidden">
      <SearchSheet variant="pill" />
    </div>
  );
}
