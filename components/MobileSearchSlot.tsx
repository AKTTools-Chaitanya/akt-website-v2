'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SearchAutocomplete } from './SearchAutocomplete';
import { chromeFor } from '@/lib/chrome';

/**
 * The mobile (<sm) header search slot, driven by `lib/chrome.ts` so search appears only where the New
 * App shows it: the live input on /search, a tappable pill on browse screens (opens /search), and
 * nothing on Home (hero search), cart, checkout, account and login. PDP uses an icon in the top bar,
 * so this renders nothing there. Desktop search is separate (always-on in the desktop header).
 */
export function MobileSearchSlot() {
  const pathname = usePathname();
  const { search } = chromeFor(pathname);

  if (search === 'none' || search === 'icon') return null;

  if (search === 'input') {
    return (
      <div className="container-x pb-3">
        <SearchAutocomplete />
      </div>
    );
  }

  // 'pill' — a search-field-shaped link to the /search screen (keeps the route crawlable for SEO).
  return (
    <div className="container-x pb-3">
      <Link
        href="/search"
        aria-label="Search products"
        className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-surface-border bg-surface-alt px-3.5 text-sm text-ink-muted transition active:bg-surface-strong"
      >
        <svg className="h-[18px] w-[18px] shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <span className="truncate">Search tools, parts or brands…</span>
      </Link>
    </div>
  );
}
