'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuthModal } from '@/lib/auth-modal';
import { useCart } from '@/lib/cart';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { ProductGrid } from '@/components/ProductGrid';
import type { Product } from '@/lib/types';

/**
 * Order Again — View all: every product the signed-in customer has paid for (via /api/buy-again →
 * api-app-buy-again + live catalogue prices), newest first, with the per-card "N orders · Mon YYYY"
 * history line. The "View all" destination of the home rail.
 *
 * PAGING. The staging endpoint pages (AKT-BUYAGAIN-PAGING). We load page by page and stop on the New
 * App's guard: a page is the last one when it is SHORT (`total < PAGE`) or adds no new product id — so
 * this is correct against both the paged server and one that ignores `page` and answers the first page
 * to every request (it then stops after page 1, never loops). `PAGE` equals the endpoint's own cap.
 */
type State = 'loading' | 'guest' | 'ready' | 'error';

const PAGE = 20;

export default function BuyAgainAllPage() {
  const { openLogin } = useAuthModal();
  const { mode, ready } = useCart();
  const [state, setState] = useState<State>('loading');
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Ids already shown, so a server that repeats a page cannot duplicate a card or loop the pager.
  const seen = useRef<Set<string>>(new Set());

  const fetchPage = useCallback(async (page: number) => {
    const r = await fetch(`/api/buy-again?page=${page}`, { cache: 'no-store' });
    if (r.status === 401) return { guest: true as const };
    const j = await r.json().catch(() => ({}));
    if (!j?.ok) throw new Error('unavailable');
    const pageProducts = (j.data.products ?? []) as Product[];
    const pageMeta = (j.data.meta ?? {}) as Record<string, string>;
    const total = Number(j.data.total) || 0; // this page's history length (before dedupe/hydration)
    return { guest: false as const, pageProducts, pageMeta, total };
  }, []);

  // First page (and re-sync on the cart's login mode — a modal sign-in loads the list without a refresh;
  // trust the authed endpoint's 401, not the stale `mode`, so a sign-in elsewhere never leaves "Sign in").
  const load = useCallback(async () => {
    setState('loading');
    seen.current = new Set();
    try {
      const res = await fetchPage(1);
      if (res.guest) return setState('guest');
      const { pageProducts, pageMeta, total } = res;
      const fresh = pageProducts.filter((p) => !seen.current.has(String(p.pro_id)));
      fresh.forEach((p) => seen.current.add(String(p.pro_id)));
      setProducts(fresh);
      setMeta(pageMeta);
      setHasMore(total >= PAGE && fresh.length > 0);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const next = Math.floor(products.length / PAGE) + 2; // page index after what we hold (1-based)
    try {
      const res = await fetchPage(next);
      if (res.guest) { setHasMore(false); return setState('guest'); }
      const { pageProducts, pageMeta, total } = res;
      const fresh = pageProducts.filter((p) => !seen.current.has(String(p.pro_id)));
      fresh.forEach((p) => seen.current.add(String(p.pro_id)));
      setProducts((prev) => [...prev, ...fresh]);
      setMeta((prev) => ({ ...prev, ...pageMeta }));
      // Short page OR no new ids ⇒ end (the latter also stops a non-paging server after page 1).
      setHasMore(total >= PAGE && fresh.length > 0);
    } catch {
      setHasMore(false); // a failed "load more" just stops paging; what's shown stays
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loadingMore, products.length]);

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
        <>
          <div className="mt-6"><ProductGrid products={products} meta={meta} listName="Order again — all" /></div>
          {hasMore && (
            <div className="mt-8 text-center">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex rounded-xl border border-surface-border px-6 py-3 text-sm font-semibold text-ink transition hover:border-ink disabled:opacity-60"
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-ink-soft">You haven&apos;t purchased anything yet.</p>
          <Link href="/categories" className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Browse products</Link>
        </div>
      ))}
    </div>
  );
}
