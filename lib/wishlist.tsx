'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from './types';
import { useAuthModal } from './auth-modal';
import { useCart } from './cart';
import { useRevalidateOnRestore } from './useRevalidateOnRestore';

/**
 * Website wishlist — on the shared New-App wishlist APIs (api-get-wishlist / api-add-wishlist /
 * api-delete-wishlist) through the BFF. Ported from the New App useWishlist (@ 4f408f7).
 *
 * Membership is a Set of product ids from ONE list fetch, shared app-wide — there is no per-product
 * "is wishlisted" flag anywhere. A product card reads `has(id)`; the Wishlist screen reads `products`.
 *
 * Mutations are OPTIMISTIC with rollback: add prepends the product (dedup-guarded), remove filters it;
 * on error we restore the pre-mutation snapshot and surface the server's VERBATIM message; we then
 * re-read the authoritative list (so price/stock stay fresh and the cap/dup truth wins). A synchronous
 * per-product latch collapses double-clicks to one request. A signed-out toggle opens login and calls
 * no API. Nothing here enforces the item cap — the server owns it.
 */

type Mode = 'loading' | 'guest' | 'server';
interface Notice { text: string; tone: 'success' | 'error' }

interface WishlistContextValue {
  products: Product[];
  count: number;
  ready: boolean;
  error: boolean;
  mode: Mode;
  has: (pid: number) => boolean;
  toggle: (product: Product) => void;
  remove: (pid: number) => void;
  refresh: () => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  let json: Record<string, unknown> = {};
  try { json = await res.json(); } catch { /* no body */ }
  return { status: res.status, ok: res.ok && json?.ok !== false, data: json?.data as { products?: Product[] } | undefined, message: json?.message as string | undefined };
}

const pidOf = (p: Product): number => Number(p.pro_id ?? (p as { id?: number }).id) || 0;

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { openLogin } = useAuthModal();
  // The cart's login mode is the app's single sign-in signal (LoginModal calls cart.refresh() on
  // success, flipping it guest→server; logout flips it back). Keying the wishlist off it re-syncs on
  // sign-in without a page refresh, and clears it on logout so no list leaks to the next viewer.
  const { mode: cartMode } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [ids, setIds] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>('loading');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const inFlight = useRef<Set<number>>(new Set());
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyList = useCallback((list: Product[]) => {
    setProducts(list);
    setIds(new Set(list.map(pidOf)));
  }, []);

  const init = useCallback(async () => {
    try {
      const r = await api('GET', '/api/wishlist');
      if (r.status === 401) { setMode('guest'); applyList([]); setError(false); setReady(true); return; }
      if (r.ok && r.data?.products) { applyList(r.data.products); setMode('server'); setError(false); }
      else { setMode('server'); setError(true); } // signed in but the list could not be read → retry
    } catch {
      setMode('server'); setError(true);
    } finally {
      setReady(true);
    }
  }, [applyList]);

  useEffect(() => {
    if (cartMode === 'loading') return; // wait until the cart has hydrated (auth signal is 'loading')
    // Trust the authed endpoint: init() reports a 401 as 'guest', so always attempt it rather than
    // keying off the cart's `mode`, which can freeze at 'guest' after a sign-in on another screen and
    // leave the wishlist showing the signed-out prompt. cartMode stays a dep to re-sync on login/logout.
    void init();
  }, [cartMode, init]);

  // Re-check the session on a bfcache Back/Forward restore so a signed-out viewer can't be shown a
  // restored wishlist (AKT-V2-P1-09); init() reports a 401 as 'guest'.
  useRevalidateOnRestore(() => { void init(); });

  const flash = useCallback((text: string, tone: Notice['tone']) => {
    setNotice({ text, tone });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
  }, []);
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  const has = useCallback((pid: number) => ids.has(Number(pid)), [ids]);

  const mutate = useCallback(async (product: Product, wanted: boolean) => {
    const pid = pidOf(product);
    if (!pid || inFlight.current.has(pid)) return;
    inFlight.current.add(pid);

    const snapshot = products;
    // optimistic
    if (wanted) {
      setProducts((cur) => (cur.some((p) => pidOf(p) === pid) ? cur : [product, ...cur]));
      setIds((cur) => new Set(cur).add(pid));
    } else {
      setProducts((cur) => cur.filter((p) => pidOf(p) !== pid));
      setIds((cur) => { const n = new Set(cur); n.delete(pid); return n; });
    }

    try {
      const r = wanted
        ? await api('POST', '/api/wishlist/items', { product_id: pid })
        : await api('DELETE', `/api/wishlist/items/${pid}`);
      if (!r.ok) {
        applyList(snapshot); // rollback to the pre-mutation snapshot
        flash(r.message || (wanted ? 'This item could not be saved.' : 'This item could not be removed.'), 'error');
      } else {
        flash(wanted ? 'Saved to wishlist' : 'Removed from wishlist', 'success');
      }
    } catch {
      applyList(snapshot);
      flash(wanted ? 'This item could not be saved.' : 'This item could not be removed.', 'error');
    } finally {
      inFlight.current.delete(pid);
      void init(); // reconcile with the authoritative list (cap/dup truth, fresh price/stock)
    }
  }, [products, applyList, flash, init]);

  const toggle = useCallback((product: Product) => {
    if (mode !== 'server') { openLogin(); return; } // signed-out → login, no API call
    void mutate(product, !has(pidOf(product)));
  }, [mode, openLogin, mutate, has]);

  const remove = useCallback((pid: number) => {
    const product = products.find((p) => pidOf(p) === Number(pid));
    if (product) void mutate(product, false);
  }, [products, mutate]);

  const value = useMemo<WishlistContextValue>(() => ({
    products, count: ids.size, ready, error, mode, has, toggle, remove, refresh: init,
  }), [products, ids, ready, error, mode, has, toggle, remove, init]);

  return (
    <WishlistContext.Provider value={value}>
      {children}
      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 sm:bottom-6" role="status" aria-live="polite">
          <span className={`pointer-events-auto rounded-full px-4 py-2 text-sm font-semibold shadow-card ${notice.tone === 'error' ? 'bg-brand text-white' : 'bg-ink text-white'}`}>
            {notice.text}
          </span>
        </div>
      )}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within <WishlistProvider>');
  return ctx;
}
