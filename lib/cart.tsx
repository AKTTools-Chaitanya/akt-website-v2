'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CartSummary, CartLine } from './cart-types';
import { createSerialQueue } from './queue';

/**
 * Website cart — on the SHARED New-App cart APIs (api-get-cart/add/update/remove) through the BFF.
 *
 * The cart is keyed server-side on a stable httpOnly `device_id` cookie, so BOTH a guest and a
 * logged-in visitor read/mutate the same shared device cart (server-authoritative prices, stock and
 * totals). `mode` reflects LOGIN status only — it drives UI gates (e.g. coupon needs sign-in) — while
 * the cart DATA always comes from the shared device cart.
 *
 * NOT YET: an account-bound cart and guest→login merge. Those need a react-api session token, which
 * the website's current (storefront_v2) login does not issue — deferred to the auth-migration phase
 * (documented in docs/architecture/cart-checkout-backend-contract-verification-2026-11-30.md).
 *
 * The public shape (items/count/subtotal/add/setQty/ready/summary/…) is unchanged so existing
 * consumers (QuickAdd, CartCount, cart page, drawer) keep working.
 */
export interface CartItem {
  id: string;         // product id as string (legacy consumers key on this)
  pid?: number;
  name: string;
  price: number;      // unit price in ₹ (sale price)
  image: string;
  slug: string;
  qty: number;
  available?: number;
  inStock?: boolean;
  lowStock?: boolean;
  maxOrder?: number;
}

type Mode = 'loading' | 'guest' | 'server';

interface CartContextValue {
  items: CartItem[];
  count: number;
  subtotal: number;         // ₹ — server grand total
  ready: boolean;
  mode: Mode;               // login status (guest = not signed in, server = signed in)
  syncing: boolean;
  summary: CartSummary | null;
  add: (item: Omit<CartItem, 'qty'>, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  applyCoupon: (code: string) => Promise<{ ok: boolean; message?: string }>;
  removeCoupon: () => void;
  refresh: () => void;      // re-sync from the server (e.g. after login)
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function fromServer(l: CartLine): CartItem {
  return {
    id: String(l.pid),
    pid: l.pid,
    name: l.name,
    slug: l.slug,
    image: l.image,
    price: l.unit_paise / 100,
    qty: l.qty,
    available: l.available,
    inStock: l.in_stock,
    lowStock: l.low_stock,
    maxOrder: l.max_order,
  };
}

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json: any = {};
  try {
    json = await res.json();
  } catch {
    /* no body */
  }
  return {
    status: res.status,
    ok: res.ok && json?.ok !== false,
    data: json?.data as CartSummary | undefined,
    loggedIn: json?.logged_in === true,
    message: json?.message as string | undefined,
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [summary, setSummary] = useState<CartSummary | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const modeRef = useRef<Mode>('loading');
  modeRef.current = mode;
  // One queue per provider instance: every cart mutation runs serially, so an absolute-quantity
  // change always reads the cart the previous mutation left (no compounded add/minus deltas).
  const enqueue = useRef(createSerialQueue()).current;

  const applyServer = useCallback((s?: CartSummary) => {
    if (!s) return;
    setSummary(s);
    setItems(s.items.map(fromServer));
  }, []);

  /** Load the shared device cart and set login-driven mode. */
  const init = useCallback(async () => {
    const r = await api('GET', '/api/cart');
    if (r.ok && r.data) {
      applyServer(r.data);
      setMode(r.loggedIn ? 'server' : 'guest');
    } else {
      // Backend/network hiccup — show an empty cart; the UI's retry re-runs init().
      setMode('guest');
    }
    setReady(true);
  }, [applyServer]);

  useEffect(() => {
    init();
  }, [init]);

  /**
   * Every mutation hits the shared cart (optimistic, reconciled from the server response), and is
   * SERIALISED through `enqueue` so two overlapping quantity changes on the same line cannot each
   * read the same stale quantity and compound their deltas. On an unknown outcome we re-read the
   * authoritative cart — we never silently retry a non-idempotent delta.
   */
  const serverCall = useCallback((fn: () => Promise<Awaited<ReturnType<typeof api>>>) => {
    return enqueue(async () => {
      setSyncing(true);
      try {
        const r = await fn();
        if (r.ok) applyServer(r.data);
        else await init(); // re-read the authoritative cart rather than keep an optimistic guess
      } finally {
        setSyncing(false);
      }
    });
  }, [applyServer, init, enqueue]);

  const add = useCallback(
    (item: Omit<CartItem, 'qty'>, qty = 1) => {
      // optimistic bump
      setItems((prev) => {
        const i = prev.findIndex((x) => x.id === item.id);
        if (i >= 0) { const n = [...prev]; n[i] = { ...n[i], qty: n[i].qty + qty }; return n; }
        return [...prev, { ...item, qty }];
      });
      serverCall(() => api('POST', '/api/cart/items', { pid: Number(item.id), qty }));
    },
    [serverCall]
  );

  const setQty = useCallback(
    (id: string, qty: number) => {
      setItems((prev) => (qty <= 0 ? prev.filter((x) => x.id !== id) : prev.map((x) => (x.id === id ? { ...x, qty } : x))));
      serverCall(() => api('PATCH', `/api/cart/items/${Number(id)}`, { qty }));
    },
    [serverCall]
  );

  const remove = useCallback(
    (id: string) => {
      setItems((prev) => prev.filter((x) => x.id !== id));
      serverCall(() => api('DELETE', `/api/cart/items/${Number(id)}`));
    },
    [serverCall]
  );

  const clear = useCallback(() => {
    setItems([]);
    serverCall(() => api('POST', '/api/cart/clear'));
  }, [serverCall]);

  // Coupon stays on its current path (storefront_v2) and is OUT OF SCOPE for this phase — it is
  // gated behind sign-in and will be migrated to the shared api-apply-coupon in the coupon phase.
  const applyCoupon = useCallback(async (code: string): Promise<{ ok: boolean; message?: string }> => {
    if (modeRef.current !== 'server') return { ok: false, message: 'Please sign in to apply a coupon.' };
    setSyncing(true);
    try {
      const r = await api('POST', '/api/cart/coupon', { code });
      if (r.ok) { applyServer(r.data); return { ok: true }; }
      return { ok: false, message: r.message || 'Could not apply this coupon.' };
    } finally {
      setSyncing(false);
    }
  }, [applyServer]);

  const removeCoupon = useCallback(() => {
    if (modeRef.current !== 'server') return;
    serverCall(() => api('DELETE', '/api/cart/coupon'));
  }, [serverCall]);

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((n, i) => n + i.qty, 0);
    const subtotal = summary ? summary.totals.grand_paise / 100 : items.reduce((n, i) => n + i.qty * i.price, 0);
    return {
      items, count, subtotal, ready, mode, syncing, summary,
      add, setQty, remove, clear, applyCoupon, removeCoupon, refresh: init,
      drawerOpen, openDrawer: () => setDrawerOpen(true), closeDrawer: () => setDrawerOpen(false),
    };
  }, [items, ready, mode, syncing, summary, add, setQty, remove, clear, applyCoupon, removeCoupon, init, drawerOpen]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within <CartProvider>');
  return ctx;
}
