import Link from 'next/link';
import Image from 'next/image';
import { CartCount } from './CartCount';
import { AccountButton } from './AccountButton';
import { SearchAutocomplete } from './SearchAutocomplete';

/**
 * Header — matches the New App's home shell: logo + a prominent search, minimal icons. No
 * announcement bar and no category nav row (the New App has neither). The search is the app's
 * pinned search: a warm rounded field, red glyph, with voice/camera affordances.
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
          <IconLink href="/wishlist" label="Wishlist" icon={<HeartIcon className="h-5 w-5" />} />
          <CartCount />
        </nav>
      </div>

      {/* Mobile search — same pinned search, full-width row. */}
      <div className="container-x pb-3 sm:hidden">
        <SearchAutocomplete />
      </div>
    </header>
  );
}

function IconLink({ href, label, icon }: { href: string; label: string; icon: React.ReactNode }) {
  return (
    <Link href={href} aria-label={label} className="flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-ink-soft transition hover:text-brand">
      {icon}
      <span className="hidden text-[10px] font-medium sm:block">{label}</span>
    </Link>
  );
}

function HeartIcon({ className }: { className?: string }) {
  return (<svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M20.8 6.6a5 5 0 0 0-8.8-2.2A5 5 0 0 0 3.2 6.6c0 4.4 8.8 10 8.8 10s8.8-5.6 8.8-10Z" /></svg>);
}
