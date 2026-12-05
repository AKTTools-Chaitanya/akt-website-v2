'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';

/**
 * Option A account sidebar (desktop only — on mobile the global MobileTopBar + BottomNav carry nav).
 * Mirrors the New App LandingScreen order. Wallet / Wishlist / Help & Support / Delete account are
 * shown as disabled "Soon" rows until their phase ships, so the hub matches the approved Option A
 * without dead links.
 */
const icon = (p: string) => (
  <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={p} />
  </svg>
);
const ICONS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  box: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10',
  pin: 'M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  wallet: 'M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2H3zM3 9v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4h-6a2 2 0 0 1 0-4h6',
  heart: 'M20.8 6.6a5 5 0 0 0-7-.2l-1.8 1.7-1.8-1.7a5 5 0 1 0-6.8 7.3l8.6 8.3 8.6-8.3a5 5 0 0 0 .2-7.1z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 1.9-2.5 3.7',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6',
  trash: 'M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13',
};

const LIVE = [
  { href: '/account', label: 'Dashboard', d: ICONS.grid, match: (p: string) => p === '/account' },
  { href: '/account/orders', label: 'My Orders', d: ICONS.box, match: (p: string) => p.startsWith('/account/orders') },
  { href: '/account/addresses', label: 'My Addresses', d: ICONS.pin, match: (p: string) => p.startsWith('/account/addresses') },
  { href: '/account/wishlist', label: 'My Wishlist', d: ICONS.heart, match: (p: string) => p.startsWith('/account/wishlist') },
  { href: '/account/wallet', label: 'Wallet', d: ICONS.wallet, match: (p: string) => p.startsWith('/account/wallet') },
  { href: '/account/support', label: 'Help & Support', d: ICONS.help, match: (p: string) => p.startsWith('/account/support') },
];
const SOON: { label: string; d: string }[] = [];

export function AccountSidebar({ className = '' }: { className?: string }) {
  const pathname = usePathname() || '/account';
  const router = useRouter();
  const { refresh } = useCart();

  async function logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      await refresh();
    } finally {
      router.push('/');
      router.refresh();
    }
  }

  const base = 'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition';
  return (
    <aside className={className} aria-label="Account navigation">
      <nav className="sticky top-28 flex flex-col gap-1">
        {LIVE.map((it) => {
          const active = it.match(pathname);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={active ? 'page' : undefined}
              className={`${base} ${active ? 'bg-surface-alt text-ink' : 'text-ink-soft hover:bg-surface-alt hover:text-ink'}`}
            >
              {active && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand" />}
              {icon(it.d)}
              <span>{it.label}</span>
            </Link>
          );
        })}
        {SOON.map((it) => (
          <span key={it.label} className={`${base} cursor-default text-ink-muted`} aria-disabled title="Coming soon">
            {icon(it.d)}
            <span>{it.label}</span>
            <span className="ml-auto rounded-full bg-surface-strong px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">Soon</span>
          </span>
        ))}
        <div className="mt-2 flex flex-col gap-1 border-t border-surface-border pt-2">
          <button type="button" onClick={logout} className={`${base} text-ink-soft hover:bg-surface-alt hover:text-ink`}>
            {icon(ICONS.user)}
            <span>Log out</span>
          </button>
          <Link
            href="/account/delete"
            aria-current={pathname.startsWith('/account/delete') ? 'page' : undefined}
            className={`${base} ${pathname.startsWith('/account/delete') ? 'bg-surface-alt text-ink' : 'text-ink-soft hover:bg-surface-alt hover:text-ink'}`}
          >
            {pathname.startsWith('/account/delete') && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand" />}
            {icon(ICONS.trash)}
            <span>Delete account</span>
          </Link>
        </div>
      </nav>
    </aside>
  );
}
