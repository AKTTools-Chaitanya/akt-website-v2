import Link from 'next/link';
import Image from 'next/image';
import { CartCount } from './CartCount';
import { AccountButton } from './AccountButton';
import { SearchAutocomplete } from './SearchAutocomplete';
import { SmartTopNav } from './SmartTopNav';

/**
 * Header — logo + a prominent search + Account/Cart, with the desktop "smart" top nav below (Home ·
 * All Categories · Shop by Brand · Track Order · Support, current page hidden). On mobile the bottom
 * tab bar handles navigation, so the nav bar is desktop-only.
 */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="container-x flex items-center gap-3 py-3 sm:gap-5">
        <Link href="/" className="shrink-0" aria-label="AKTTOOLS home">
          <Image src="/akt-logo.png" alt="AKTTOOLS — Akinfo Tools Private Limited" width={84} height={50} priority className="h-10 w-auto sm:h-11" />
        </Link>

        {/* Desktop search — the New App's pinned search, inline, with shared-index autocomplete. */}
        <div className="hidden min-w-0 flex-1 sm:block">
          <SearchAutocomplete />
        </div>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          <AccountButton />
          <CartCount />
        </nav>
      </div>

      {/* Mobile search — same pinned search, full-width row. */}
      <div className="container-x pb-3 sm:hidden">
        <SearchAutocomplete />
      </div>

      {/* Desktop smart top nav (hides the current page's own link). Mobile uses the bottom tab bar. */}
      <SmartTopNav />
    </header>
  );
}
