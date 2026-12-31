'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { WishlistCount } from './WishlistCount';
import { SearchSheet } from './SearchSheet';
import { useMobileTitleEntry } from '@/lib/mobile-header';
import { chromeFor } from '@/lib/chrome';
import { uiCards } from '@/lib/theme';

/**
 * Mobile (<sm) app-style top bar — the New App's category/detail chrome: a back arrow, the page
 * title, and the cart. No standalone logo or account button on inner pages (both move off; account
 * lives in the bottom tab bar). The home screen keeps the brand logo (no back, nothing to go back to).
 *
 * Title source: a per-pathname map for fixed routes; pages whose title is dynamic (a category or
 * product name) publish it via <SetMobileTitle> (see lib/mobile-header).
 */
const TITLES: Record<string, string> = {
  '/cart': 'Your cart',
  '/account': 'Your account',
  '/account/orders': 'My Orders',
  '/account/buy-again': 'Order again',
  '/account/addresses': 'Saved addresses',
  '/search': 'Search',
  '/checkout': 'Checkout',
  '/contact-us': 'Support',
  '/categories': 'All Categories',
  '/blog': 'Repair guide',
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
  // The product page and the repair guide have their own h1; this bar must not be a second one.
  const TitleTag = uiCards && (/^\/blog(\/|$)/.test(pathname) || pathname.startsWith('/product/details/')) ? 'p' : 'h1';
  const chrome = chromeFor(pathname); // central per-route config (search icon + cart visibility)

  // Browse / search screens (a full-width search field sits right below) carry their back arrow and
  // wishlist INSIDE that field's row — see MobileSearchSlot — so the page title no longer needs its own
  // row. Dropping this bar there reclaims ~48px at the top of every category, brand and search page
  // (the title was redundant with the subcategory rail + breadcrumb that already name where you are).
  // Pages with no field below (cart, account, checkout, PDP, info) keep this bar: it is their only label.
  if (!isHome && (chrome.search === 'pill' || chrome.search === 'input')) return null;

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
        <TitleTag className="min-w-0 flex-1 truncate text-[17px] font-bold leading-tight text-ink">{title}</TitleTag>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {/* Home keeps the brand logo on the left; its action slot carries two quick links beside it —
            Wishlist (saved products) and Support (help & order assistance). */}
        {isHome && (
          <>
            <WishlistCount />
            <Link
              href="/account/support"
              aria-label="Support"
              className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
            >
              <svg className="h-[21px] w-[21px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 13v-2a7 7 0 0 1 14 0v2" />
                <rect x="3" y="12.5" width="4" height="6.5" rx="1.6" />
                <rect x="17" y="12.5" width="4" height="6.5" rx="1.6" />
                <path d="M19 19v.4a3 3 0 0 1-3 3h-2.5" />
              </svg>
            </Link>
          </>
        )}
        {/* Cart: a "Continue shopping" shortcut ON the title row, aligned with the "Your cart" title
            (New App CartScreen header parity). This replaces the separate Continue-shopping row the
            cart page used to draw below the title on mobile, so the cart content starts higher. */}
        {pathname === '/cart' && (
          <Link
            href="/"
            className="whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold text-brand transition hover:bg-surface-strong"
          >
            Continue shopping
          </Link>
        )}
        {/* PDP: a search icon (keeps the gallery high), mirroring the New App's Product header. Opens
            the keyboard-aware search sheet (a bare /search link would redirect to /categories). */}
        {chrome.search === 'icon' && <SearchSheet variant="icon" />}
        {/* The Cart lives in the bottom tab bar, so the header's product-action slot shows the WISHLIST
            (not a duplicate cart) on browse + PDP — a heart to the saved-products screen. */}
        {chrome.headerCart && <WishlistCount />}
      </div>
    </div>
  );
}
