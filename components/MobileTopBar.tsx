'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { CartCount } from './CartCount';
import { useMobileTitleEntry } from '@/lib/mobile-header';
import { chromeFor } from '@/lib/chrome';

/**
 * Mobile (<sm) app-style top bar — the New App's category/detail chrome: a back arrow, the page
 * title, and the cart. No standalone logo or account button on inner pages (both move off; account
 * lives in the bottom tab bar). The home screen keeps the brand logo (no back, nothing to go back to).
 *
 * Title source: a per-pathname map for fixed routes; pages whose title is dynamic (a category or
 * product name) publish it via <SetMobileTitle> (see lib/mobile-header).
 */
const TITLES: Record<string, string> = {
  '/cart': 'Cart',
  '/account': 'Your account',
  '/account/orders': 'My Orders',
  '/account/buy-again': 'Order again',
  '/account/addresses': 'Saved addresses',
  '/search': 'Search',
  '/checkout': 'Checkout',
  '/contact-us': 'Support',
  '/categories': 'All Categories',
  '/brands': 'Shop by Brand',
  '/privacy-policy': 'Privacy policy',
  '/return-policy': 'Return policy',
  '/terms-conditions': 'Terms & conditions',
  '/shipping-payment-policy': 'Shipping & payment',
};

export function MobileTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const entry = useMobileTitleEntry();
  const isHome = pathname === '/';
  const title = (entry && entry.path === pathname ? entry.title : TITLES[pathname]) ?? 'AKTTOOLS';
  const chrome = chromeFor(pathname); // central per-route config (search icon + cart visibility)

  return (
    <div className="container-x flex items-center gap-1.5 py-2.5">
      {!isHome && (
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
      )}

      {isHome ? (
        <Link href="/" className="shrink-0" aria-label="AKTTOOLS home">
          <Image src="/akt-logo.png" alt="AKTTOOLS — Akinfo Tools Private Limited" width={84} height={50} priority className="h-9 w-auto" />
        </Link>
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold leading-tight text-ink">{title}</h1>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {/* PDP: a search icon (keeps the gallery high), mirroring the New App's Product header. */}
        {chrome.search === 'icon' && (
          <Link
            href="/search"
            aria-label="Search products"
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
          >
            <svg className="h-[21px] w-[21px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </Link>
        )}
        {/* Header cart icon only where the New App shows it (browse + PDP). The Cart bottom-tab is
            always present, so this is omitted on Home/Search/Cart/Checkout/Account to avoid duplication. */}
        {chrome.headerCart && <CartCount variant="icon" />}
      </div>
    </div>
  );
}
