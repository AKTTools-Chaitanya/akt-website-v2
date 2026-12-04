'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';

interface SessionUser { id: number; name: string; email: string; phone: string }

/**
 * Account home. Identity is read from the SERVER (/api/auth/session → api-get-profile); the browser
 * never sees the token. Provides the logout control for the shared-auth session. Minimal by design —
 * uses the existing New-App design tokens, introduces no new visual identity.
 */
export default function AccountPage() {
  const router = useRouter();
  const { refresh } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<'loading' | 'guest' | 'authed'>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/auth/session', { cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (j?.authenticated && j?.user) { setUser(j.user); setState('authed'); }
        else setState('guest');
      } catch {
        if (alive) setState('guest');
      }
    })();
    return () => { alive = false; };
  }, []);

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
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="text-xl font-semibold text-ink">Your account</h1>

      {state === 'loading' && <p className="mt-4 text-sm text-ink-muted">Loading…</p>}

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
        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-surface-border bg-surface p-6">
            <p className="text-[13px] text-ink-muted">Signed in as</p>
            <p className="mt-1 text-base font-semibold text-ink">{user.name || `+91 ${user.phone}`}</p>
            {user.email && <p className="text-sm text-ink-muted">{user.email}</p>}
          </div>

          <nav className="divide-y divide-surface-border overflow-hidden rounded-2xl border border-surface-border bg-surface">
            {[
              { href: '/account/orders', label: 'My Orders', sub: 'Track, reorder & view past orders' },
              { href: '/account/buy-again', label: 'Order again', sub: 'Everything you’ve bought before' },
              { href: '/account/addresses', label: 'Saved addresses', sub: 'Delivery addresses' },
              { href: '/contact-us', label: 'Customer support', sub: 'Help & complaints' },
            ].map((it) => (
              <Link key={it.href} href={it.href} className="flex items-center justify-between gap-3 px-6 py-4 hover:bg-surface-strong/40">
                <span>
                  <span className="block text-sm font-medium text-ink">{it.label}</span>
                  <span className="block text-xs text-ink-muted">{it.sub}</span>
                </span>
                <span aria-hidden className="text-ink-muted">›</span>
              </Link>
            ))}
          </nav>

          <button
            type="button"
            onClick={logout}
            disabled={busy}
            className="w-full rounded-lg border border-surface-border py-3 text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60 sm:w-auto sm:px-6"
          >
            {busy ? 'Signing out…' : 'Log out'}
          </button>
        </div>
      )}
    </main>
  );
}
