import Link from 'next/link';
import Image from 'next/image';
import { CartCount } from './CartCount';
import { AccountButton } from './AccountButton';
import { SearchAutocomplete } from './SearchAutocomplete';
import { CategoryNav } from './CategoryNav';
import { getCategoryNav } from '@/lib/catalog';

/**
 * Header — logo + a prominent search + minimal icons, with a category navigator below: a desktop
 * mega-menu / mobile drill-down over the shared taxonomy. Server component; the nav tree is fetched
 * once (cached) and passed to the client CategoryNav.
 */
export async function Header() {
  const nav = await getCategoryNav().catch(() => []);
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

      {/* Category navigation — desktop mega-menu + mobile/tablet drill-down (one responsive component). */}
      <CategoryNav items={nav} />
    </header>
  );
}
