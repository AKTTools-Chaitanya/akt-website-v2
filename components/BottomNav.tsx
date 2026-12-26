'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { chromeFor } from '@/lib/chrome';
import { Sheet } from '@/components/ui/Sheet';
import { SearchAutocomplete } from '@/components/SearchAutocomplete';

/**
 * Mobile-only bottom tab bar — mirrors the New App (Home · Explore · Categories · Cart · Account).
 *
 * Explore is NOT a link to /search. In the New App, Explore opens the Search screen (a search box over
 * recent + popular searches); on the website the same experience lives in a sheet, because the /search
 * ROUTE redirects an empty query to /categories for SEO (blank search pages must not be indexed — see
 * SearchSheet). A plain <Link href="/search"> therefore bounced Explore straight to the Categories page,
 * making Explore and Categories the same destination. So Explore opens the shared search sheet instead —
 * the identical "tap search → search UI" the header and Home already use — and Categories stays distinct.
 */
const ITEMS = [
  { key: 'home', href: '/', label: 'Home', icon: 'home' },
  { key: 'explore', label: 'Explore', icon: 'search' }, // opens the search sheet (no href)
  { key: 'categories', href: '/categories', label: 'Categories', icon: 'grid' },
  { key: 'cart', href: '/cart', label: 'Cart', icon: 'cart' },
  { key: 'account', href: '/account', label: 'Account', icon: 'user' },
] as const;

function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
}

export function BottomNav() {
  const pathname = usePathname();
  const { count } = useCart();
  const [searchOpen, setSearchOpen] = useState(false);

  // Close the search sheet on any navigation — a submitted query lands on /search?q=…, so the pathname
  // changes and the sheet must not linger over the results (same rule as SearchSheet). Skip the mount.
  const armed = useRef(false);
  useEffect(() => {
    if (!armed.current) { armed.current = true; return; }
    setSearchOpen(false);
  }, [pathname]);

  // Visibility is centralised in lib/chrome: hidden on focused flows (checkout, orders, account tasks,
  // support), shown on browsing + tab roots — matching the New App's per-screen `bottomNav` decisions.
  if (!chromeFor(pathname).bottomNav) return null;

  const tabClass = (active: boolean) =>
    `relative flex h-14 w-full flex-col items-center justify-center gap-1 transition ${active ? 'text-brand' : 'text-ink-soft active:text-brand'}`;

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
      >
        <ul className="grid grid-cols-5">
          {ITEMS.map((it) => {
            const body = (
              <>
                <span className="relative">
                  <Icon name={it.icon} />
                  {it.icon === 'cart' && count > 0 && (
                    <span className="absolute -right-2 -top-1.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-white">
                      {count}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-none">{it.label}</span>
              </>
            );

            // Explore has no route — it opens the shared search sheet (see the block comment above).
            if (it.key === 'explore') {
              return (
                <li key={it.key}>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={searchOpen}
                    className={tabClass(searchOpen)}
                  >
                    {body}
                  </button>
                </li>
              );
            }

            const active = isActive(pathname, it.href);
            return (
              <li key={it.key}>
                <Link href={it.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
                  {body}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* The Explore search surface — identical to SearchSheet: a top full-bleed sheet with the live,
          autofocused panel (recent + popular searches, then typeahead), submit → /search?q=…. */}
      <Sheet open={searchOpen} onClose={() => setSearchOpen(false)} variant="sheet" anchor="top" fullBleed ariaLabel="Search products">
        <SearchAutocomplete autoFocus layout="panel" onClose={() => setSearchOpen(false)} />
      </Sheet>
    </>
  );
}

function Icon({ name }: { name: string }) {
  const c = 'h-[22px] w-[22px]';
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'home': return (<svg className={c} viewBox="0 0 24 24" {...p}><path d="M4 11 12 4l8 7M6 10v9h12v-9" /></svg>);
    case 'grid': return (<svg className={c} viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>);
    case 'search': return (<svg className={c} viewBox="0 0 24 24" {...p}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>);
    case 'cart': return (<svg className={c} viewBox="0 0 24 24" {...p}><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h2l2.4 12.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L21 7H6" /></svg>);
    case 'user': return (<svg className={c} viewBox="0 0 24 24" {...p}><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 4-6 8-6s8 2 8 6" /></svg>);
    default: return null;
  }
}
