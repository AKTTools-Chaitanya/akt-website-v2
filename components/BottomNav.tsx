'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { chromeFor } from '@/lib/chrome';

/** Mobile-only bottom tab bar — mirrors the New App (Home · Explore · Categories · Cart · Account). */
const ITEMS = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/search', label: 'Explore', icon: 'search' },
  { href: '/categories', label: 'Categories', icon: 'grid' },
  { href: '/cart', label: 'Cart', icon: 'cart' },
  { href: '/account', label: 'Account', icon: 'user' },
] as const;

function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
}

export function BottomNav() {
  const pathname = usePathname();
  const { count } = useCart();
  // Visibility is centralised in lib/chrome: hidden on focused flows (checkout, orders, account tasks,
  // support), shown on browsing + tab roots — matching the New App's per-screen `bottomNav` decisions.
  if (!chromeFor(pathname).bottomNav) return null;
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITEMS.map((it) => {
          const active = isActive(pathname, it.href);
          return (
            <li key={it.label}>
              <Link
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-14 flex-col items-center justify-center gap-1 transition ${active ? 'text-brand' : 'text-ink-soft active:text-brand'}`}
              >
                <span className="relative">
                  <Icon name={it.icon} />
                  {it.icon === 'cart' && count > 0 && (
                    <span className="absolute -right-2 -top-1.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-white">
                      {count}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-none">{it.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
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
