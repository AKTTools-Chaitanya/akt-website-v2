'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';

interface SessionUser { id: number; name: string; email: string; phone: string }

/** Option A hub menu — mirrors the New App LandingScreen order. */
const hubIcon = (d: string) => (
  <svg className="h-[21px] w-[21px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const HUB_D = {
  box: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10',
  repeat: 'M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  pin: 'M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  wallet: 'M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2H3zM3 9v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4h-6a2 2 0 0 1 0-4h6',
  heart: 'M20.8 6.6a5 5 0 0 0-7-.2l-1.8 1.7-1.8-1.7a5 5 0 1 0-6.8 7.3l8.6 8.3 8.6-8.3a5 5 0 0 0 .2-7.1z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 1.9-2.5 3.7',
};
const LIVE_LINKS = [
  { href: '/account/orders', label: 'My Orders', sub: 'Track orders & view invoices', d: HUB_D.box },
  { href: '/account/buy-again', label: 'Order again', sub: 'Everything you’ve bought before', d: HUB_D.repeat },
  { href: '/account/addresses', label: 'My Addresses', sub: 'Delivery addresses', d: HUB_D.pin },
  { href: '/account/wishlist', label: 'My Wishlist', sub: 'Saved products', d: HUB_D.heart },
  { href: '/account/wallet', label: 'Wallet', sub: 'Balance & top-up', d: HUB_D.wallet },
  { href: '/account/support', label: 'Help & Support', sub: 'Order help & requests', d: HUB_D.help },
];
const SOON_LINKS: { label: string; sub: string; d: string }[] = [];

/**
 * Account home. Identity is read from the SERVER (/api/auth/session → api-get-profile); the browser
 * never sees the token. Provides the logout control for the shared-auth session. Minimal by design —
 * uses the existing New-App design tokens, introduces no new visual identity.
 */
export default function AccountPage() {
  const router = useRouter();
  const { refresh, mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<'loading' | 'guest' | 'authed'>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [busy, setBusy] = useState(false);

  // The session COOKIE is the single source of truth for identity — the same signal checkout reads
  // server-side. Verify it directly (not via the cart's `mode`) and set the state in BOTH directions,
  // on mount, whenever the tab regains focus, and on a Back/Forward bfcache restore.
  //
  // Previously this keyed off `mode === 'server'` and short-circuited to 'guest' otherwise. On Android,
  // after a customer signed in on another screen (e.g. checkout), returning to a cached/bfcache-restored
  // Account page left `mode` frozen at 'guest', so the page showed "You're not signed in" even though the
  // server session was valid. Trusting the session and re-syncing on every opportunity fixes that without
  // weakening anything: a signed-out or deleted customer still always falls back to 'guest'.
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const sync = async () => {
      try {
        const j = await fetch('/api/auth/session', { cache: 'no-store' }).then((r) => r.json());
        if (!alive) return;
        if (j?.authenticated && j?.user) { setUser(j.user); setState('authed'); }
        else { setUser(null); setState('guest'); }
      } catch {
        if (alive) { setUser(null); setState('guest'); }
      }
    };
    void sync();
    const onVisible = () => { if (document.visibilityState === 'visible') void sync(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, mode]);

  // A cross-document Back/Forward restores this page from the bfcache with frozen React state and no
  // re-mount. Re-check the LIVE session both ways: a signed-out/deleted customer can never see restored
  // authenticated content (G3.7 Phase 3, req 6), AND one who signed in elsewhere sees the authed hub.
  useRevalidateOnRestore(() => {
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.authenticated && j?.user) { setUser(j.user); setState('authed'); }
        else { setUser(null); setState('guest'); }
      })
      .catch(() => { setUser(null); setState('guest'); });
  });

  async function logout() {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      await refresh(); // flip the cart back to the guest device cart
      router.push('/');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full px-4 pb-12 pt-5 lg:px-0 lg:pb-0 lg:pt-0">
      <h1 className="mb-5 hidden text-2xl font-black tracking-tight text-ink lg:block">Your account</h1>

      {state === 'loading' && <p className="text-sm text-ink-muted">Loading…</p>}

      {state === 'guest' && (
        <div className="mt-4 rounded-2xl border border-surface-border bg-surface p-6">
          <p className="text-sm text-ink-muted">You’re not signed in.</p>
          <button
            type="button"
            onClick={openLogin}
            className="mt-4 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Sign in
          </button>
        </div>
      )}

      {state === 'authed' && user && (
        <div className="mt-5 space-y-5 lg:mt-0">
          {/* Identity */}
          <div className="flex items-center gap-4 rounded-2xl border border-surface-border bg-surface p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand/10 text-base font-black text-brand">
              {(user.name || 'C').trim().charAt(0).toUpperCase() || 'C'}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-base font-semibold text-ink">{user.name || `+91 ${user.phone}`}</span>
              <span className="block truncate text-[13px] text-ink-muted">
                {user.phone ? `+91 ${user.phone}` : ''}{user.email ? `${user.phone ? ' · ' : ''}${user.email}` : ''}
              </span>
            </span>
          </div>

          {/* Desktop: a concise overview. Primary nav + Log out live in the sidebar, so the content
              doesn't repeat them — just quick cards into the live areas. */}
          <div className="hidden gap-4 lg:grid lg:grid-cols-3">
            {LIVE_LINKS.map((it) => (
              <Link key={it.href} href={it.href} className="group flex items-center gap-3.5 rounded-2xl border border-surface-border bg-surface p-5 transition hover:border-ink/20 hover:shadow-card">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-brand">{hubIcon(it.d)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{it.label}</span>
                  <span className="block text-xs text-ink-muted">{it.sub}</span>
                </span>
                <span aria-hidden className="text-ink-muted transition group-hover:translate-x-0.5">›</span>
              </Link>
            ))}
          </div>

          {/* Mobile: the full app-style menu + Log out / Delete (no sidebar on phones). */}
          <div className="space-y-4 lg:hidden">
            <nav className="divide-y divide-surface-border overflow-hidden rounded-2xl border border-surface-border bg-surface">
              {LIVE_LINKS.map((it) => (
                <Link key={it.href} href={it.href} className="flex items-center gap-3.5 px-5 py-4 active:bg-surface-strong/40">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-brand">{hubIcon(it.d)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{it.label}</span>
                    <span className="block text-xs text-ink-muted">{it.sub}</span>
                  </span>
                  <span aria-hidden className="text-ink-muted">›</span>
                </Link>
              ))}
              {SOON_LINKS.map((it) => (
                <div key={it.label} className="flex items-center gap-3.5 px-5 py-4" aria-disabled title="Coming soon">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-ink-muted">{hubIcon(it.d)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink-soft">{it.label}</span>
                    <span className="block text-xs text-ink-muted">{it.sub}</span>
                  </span>
                  <span className="rounded-full bg-surface-strong px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">Soon</span>
                </div>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={logout} disabled={busy} className="rounded-lg border border-surface-border px-6 py-3 text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60">
                {busy ? 'Signing out…' : 'Log out'}
              </button>
              <Link href="/account/delete" className="inline-flex items-center gap-2 rounded-lg border border-surface-border px-6 py-3 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
                Delete account
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
