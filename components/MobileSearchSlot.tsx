'use client';

import { usePathname, useRouter } from 'next/navigation';
import { SearchAutocomplete } from './SearchAutocomplete';
import { SearchSheet } from './SearchSheet';
import { WishlistCount } from './WishlistCount';
import { chromeFor } from '@/lib/chrome';

/**
 * The mobile (<sm) header search row, driven by `lib/chrome.ts` so search appears only where the New
 * App shows it: the live input on /search, a tappable pill on browse screens (opens a search sheet),
 * and nothing on Home (in-content search), cart, checkout, account and login. PDP uses an icon in the
 * top bar, so this renders nothing there. Desktop search is separate (always-on in the desktop header).
 *
 * This row also carries the back arrow and the wishlist on browse/search screens: MobileTopBar drops
 * its standalone title bar there, so there is a single compact row — [‹ · search field · ♡] — instead
 * of a title row stacked above a search row. One fewer row means the subcategory rail and the product
 * grid start ~48px higher on every category, brand and search page.
 */
export function MobileSearchSlot() {
  const pathname = usePathname();
  const router = useRouter();
  const { search, headerCart } = chromeFor(pathname);

  if (search === 'none' || search === 'icon') return null;

  // 'input' — the /search screen itself: the live, always-open autocomplete field. No autoFocus:
  // arriving on /search?q=… is to read results, so the keyboard must not cover them unbidden.
  // 'pill' — a search-field-shaped button that opens the keyboard-aware search sheet. (A link to bare
  // /search can't work: /search redirects an empty query to /categories for SEO — see SearchSheet.)
  const field = search === 'input' ? <SearchAutocomplete /> : <SearchSheet variant="pill" />;

  return (
    <div className="container-x flex items-center gap-1.5 pb-3 pt-0.5">
      <button
        type="button"
        onClick={() => router.back()}
        aria-label="Go back"
        className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
      >
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>
      <div className="min-w-0 flex-1">{field}</div>
      {headerCart && <WishlistCount />}
    </div>
  );
}
