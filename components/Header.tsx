import Link from 'next/link';
import Image from 'next/image';
import { HeaderCartSlot } from './HeaderCartSlot';
import { AccountButton } from './AccountButton';
import { SearchAutocomplete } from './SearchAutocomplete';
import { SmartTopNav } from './SmartTopNav';
import { MobileTopBar } from './MobileTopBar';
import { MobileSearchSlot } from './MobileSearchSlot';
import { HeaderHeightVar } from './HeaderHeightVar';

/**
 * Header.
 *   - Desktop (≥sm): logo + a prominent inline search + Account/Cart, with the "smart" top nav below
 *     (Home · All Categories · Shop by Brand · Track Order · Support, current page hidden).
 *   - Mobile (<sm): the New App's app-style compact bar (back + page title + cart; logo on home only),
 *     then a full-width search row. Account lives in the bottom tab bar. The whole header is sticky,
 *     so the search stays pinned; the listing pages pin their filter row directly beneath it.
 */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <HeaderHeightVar />
      {/* Desktop row */}
      <div className="container-x hidden items-center gap-3 py-3 sm:flex sm:gap-5">
        <Link href="/" className="shrink-0" aria-label="AKTTOOLS home">
          <Image src="/akt-logo.png" alt="AKTTOOLS — Akinfo Tools Private Limited" width={84} height={50} priority className="h-10 w-auto sm:h-11" />
        </Link>

        {/* Desktop search — the New App's pinned search, inline, with shared-index autocomplete. */}
        <div className="min-w-0 flex-1">
          <SearchAutocomplete />
        </div>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          <AccountButton />
          {/* Concept 1 / Phase D: the editable mini-cart drawer is removed from the checkout funnel. */}
          <HeaderCartSlot />
        </nav>
      </div>

      {/* Mobile app-style bar (back + title + cart). */}
      <div className="sm:hidden">
        <MobileTopBar />
      </div>

      {/* Mobile search — contextual per route (lib/chrome): the live input on /search, a tappable pill
          on browse screens, an icon on PDP (in the top bar), and nothing on Home/cart/checkout/account. */}
      <div className="sm:hidden">
        <MobileSearchSlot />
      </div>

      {/* Desktop smart top nav (hides the current page's own link). Mobile uses the bottom tab bar. */}
      <SmartTopNav />
    </header>
  );
}
