'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthModal } from '@/lib/auth-modal';
import { useCart } from '@/lib/cart';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { ProductGrid } from '@/components/ProductGrid';
import type { Product } from '@/lib/types';

/**
 * Order Again — View all: every product the signed-in customer has paid for (via /api/buy-again →
 * api-app-buy-again + live catalogue prices). The "View all" destination of the home rail. The
 * endpoint caps history at 20 today; this shows what it returns.
 */
type State = 'loading' | 'guest' | 'ready' | 'error';

export default function BuyAgainAllPage() {
  const { openLogin } = useAuthModal();
  const { mode, ready } = useCart();
  const [state, setState] = useState<State>('loading');
  const [products, setProducts] = useState<Product[]>([]);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/buy-again', { cache: 'no-store' });
      if (r.status === 401) return setState('guest');
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) return setState('error');
      setProducts(j.data.products ?? []);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  // Re-sync on the cart's login mode (the app's sign-in signal) so a modal sign-in loads the list
  // without a page refresh; a signed-out session shows the guest prompt.
  // Trust the authed endpoint (401 → 'guest'), not the stale cart `mode`, so a sign-in on another
  // screen never leaves this showing "Sign in". `mode` stays a dep to re-sync on login/logout.
  useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, mode, load]);

  // Purchase history is authed data; re-check on a bfcache Back/Forward restore so a signed-out viewer
  // can't be shown it (AKT-V2-P1-09, matching orders/account/delete).
  useRevalidateOnRestore(() => { void load(); });

  return (
    <div className="container-x py-8">
      <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">Order again</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">Order again</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Everything you&apos;ve bought before — add it back in a tap.</p>

      {state === 'loading' && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-64 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}
        </div>
      )}

      {state === 'guest' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to see everything you&apos;ve purchased.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {state === 'error' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Order again is temporarily unavailable.</p>
          <button onClick={load} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {state === 'ready' && (products.length > 0 ? (
        <div className="mt-6"><ProductGrid products={products} listName="Order again — all" /></div>
      ) : (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-ink-soft">You haven&apos;t purchased anything yet.</p>
          <Link href="/categories" className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Browse products</Link>
        </div>
      ))}
    </div>
  );
}
