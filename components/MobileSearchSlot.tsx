'use client';

import { usePathname } from 'next/navigation';
import { SearchAutocomplete } from './SearchAutocomplete';
import { SearchSheet } from './SearchSheet';
import { chromeFor } from '@/lib/chrome';

/**
 * The mobile (<sm) header search slot, driven by `lib/chrome.ts` so search appears only where the New
 * App shows it: the live input on /search, a tappable pill on browse screens (opens a search sheet),
 * and nothing on Home (in-content search), cart, checkout, account and login. PDP uses an icon in the
 * top bar, so this renders nothing there. Desktop search is separate (always-on in the desktop header).
 */
export function MobileSearchSlot() {
  const pathname = usePathname();
  const { search } = chromeFor(pathname);

  if (search === 'none' || search === 'icon') return null;

  // 'input' — the /search screen itself: the live, always-open autocomplete field. No autoFocus:
  // arriving on /search?q=… is to read results, so the keyboard must not cover them unbidden.
  if (search === 'input') {
    return (
      <div className="container-x pb-3">
        <SearchAutocomplete />
      </div>
    );
  }

  // 'pill' — a search-field-shaped button that opens the keyboard-aware search sheet. (A link to bare
  // /search can't work: /search redirects an empty query to /categories for SEO — see SearchSheet.)
  return (
    <div className="container-x pb-3">
      <SearchSheet variant="pill" />
    </div>
  );
}
