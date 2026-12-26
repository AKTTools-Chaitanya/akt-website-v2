'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CartSummary, CartLine } from './cart-types';
import { createSerialQueue } from './queue';
import { isOutOfStockRefusal, refusalIsFresh } from './stock-truth';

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
  minOrder?: number;  // MOQ (pack floor); a pack-of-30 has minOrder 30
  jumpValue?: number; // quantity step (pack size); the −/+ move by this, not by 1
  maxOrder?: number;
}

/**
 * Pack arithmetic for the cart's −/+ stepper, identical to the PDP (lib/product-detail.ts /
 * ProductStickyBuy): a line steps by `jump` (the pack size), never by a bare 1. This matters because
 * the shared backend (Product.php api-update-cart-item) coerces a delta of exactly 1 up to `min_order`
 * and floor-deletes a line that drops below it — so a piece-based ±1 stepper desynced from the server
 * (a single "−" wiped a whole pack line; a "+" jumped by the pack). Stepping by `jump` keeps the
 * optimistic UI and the server in lockstep, and below `min` we remove the line deliberately.
 */
export function packOf(item: Pick<CartItem, 'minOrder' | 'jumpValue' | 'maxOrder'>) {
  const min = item.minOrder && item.minOrder > 0 ? item.minOrder : 1;
  const jump = item.jumpValue && item.jumpValue > 0 ? item.jumpValue : (min > 1 ? min : 1);
  const max = item.maxOrder && item.maxOrder > 0 ? item.maxOrder : null;
  return { min, jump, max };
}

/** Next quantity for a "+" tap (capped at max_order); may equal the current qty when already capped. */
export function stepUp(item: CartItem): number {
  const { jump, max } = packOf(item);
  const cap = max ?? Number.POSITIVE_INFINITY;
  return Math.min(cap, item.qty + jump);
}

/** Next quantity for a "−" tap; 0 means "drop below the MOQ → remove the line". */
export function stepDown(item: CartItem): number {
  const { min, jump } = packOf(item);
  const next = item.qty - jump;
  return next < min ? 0 : next;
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
  // STOCKTRUTH + notices: the server is authoritative over the 15-min-stale listing index, so a
  // refusal is surfaced (notice) and the product is remembered sold-out (isSoldOut) for the session.
  notice: string | null;
  clearNotice: () => void;
  isSoldOut: (id: string) => boolean;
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
    minOrder: l.min_order,
    jumpValue: l.jump_value,
    maxOrder: l.max_order,
  };
}

// Browser → BFF cart request timeout. Without it a request to the BFF (or its upstream react-api)
// that STALLS rather than errors — a flaky mobile network, a backgrounded tab, a saturated PHP-FPM
// pool holding the socket — never settles. That hung promise then stalls the serial queue forever
// and every later add/±/remove silently stops reaching the server, so the cart looks frozen until a
// full page reload rebuilds the provider. A timeout converts a stall into an ordinary settled
// failure: the queue advances, serverCall re-reads the authoritative cart (rolling back the
// optimistic guess), and the customer gets a notice. 15s is comfortably above a normal slow response
// yet short enough that a wedged request self-clears without a reload.
const CART_FETCH_TIMEOUT_MS = 15_000;

async function api(method: string, path: string, body?: unknown) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CART_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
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
      code: json?.code as string | undefined,
      message: json?.message as string | undefined,
    };
  } catch (e) {
    // Timeout (abort) or a transport failure. Return a SETTLED non-ok result — never re-throw and
    // never hang — so the serial queue always advances and serverCall reconciles + notifies. The
    // code is deliberately not 'rejected', so this is never mistaken for a stock refusal.
    const aborted = e instanceof DOMException && e.name === 'AbortError';
    return {
      status: 0,
      ok: false as const,
      data: undefined as CartSummary | undefined,
      loggedIn: false,
      code: (aborted ? 'timeout' : 'network') as string | undefined,
      message: (aborted
        ? 'The cart is taking too long to respond. Please try again.'
        : 'Could not reach the cart. Please check your connection and try again.') as string | undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [summary, setSummary] = useState<CartSummary | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Products the SERVER refused for stock this session (id → timestamp). Strictly better evidence
  // than the 15-min-stale listing index; entries expire (refusalIsFresh) so a restock recovers.
  const [soldOut, setSoldOut] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string | null>(null);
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
  const init = useCallback(async (attempt = 0) => {
    const r = await api('GET', '/api/cart');
    if (r.ok && r.data) {
      applyServer(r.data);
      setMode(r.loggedIn ? 'server' : 'guest');
      setReady(true);
      return;
    }
    // AKT-BACKNAV: a FAILED /api/cart is a transient fault, NOT a confirmed sign-out. The BFF revalidates
    // the session on every read and returns null on a network/backend hiccup WITHOUT clearing the cookie
    // (lib/session.ts), so flipping straight to `guest` here made a still-signed-in customer look logged
    // out — which auto-opened the sign-in modal over their journey (the recorded S23 defect). Retry a
    // couple of times before declaring anything; stay in `loading` (skeleton, no modal) meanwhile.
    if (attempt < 2) {
      setTimeout(() => { void init(attempt + 1); }, 400 * (attempt + 1));
      return;
    }
    // Persistent failure — fall back to a usable (guest) empty cart; the UI's retry re-runs init().
    setMode('guest');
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
  const serverCall = useCallback((fn: () => Promise<Awaited<ReturnType<typeof api>>>, pid?: string) => {
    return enqueue(async () => {
      setSyncing(true);
      try {
        const r = await fn();
        if (r.ok) {
          applyServer(r.data);
        } else {
          // The server refused (or the cart is unavailable). Re-read the authoritative cart so the
          // optimistic guess is rolled back — never silently retry a non-idempotent delta.
          await init();
          // Surface the server's own wording (why the + "did nothing"); fall back to a generic line.
          setNotice(r.message || 'Your cart could not be updated.');
          // STOCKTRUTH: a stock refusal came from the LIVE table and beats the stale index — remember
          // it so the card stops offering "Add" and shows the sold-out state, like the New App.
          if (pid && r.code === 'rejected' && isOutOfStockRefusal(r.message)) {
            setSoldOut((prev) => ({ ...prev, [pid]: Date.now() }));
          }
        }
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
      serverCall(() => api('POST', '/api/cart/items', { pid: Number(item.id), qty }), item.id);
    },
    [serverCall]
  );

  const setQty = useCallback(
    (id: string, qty: number) => {
      setItems((prev) => (qty <= 0 ? prev.filter((x) => x.id !== id) : prev.map((x) => (x.id === id ? { ...x, qty } : x))));
      serverCall(() => api('PATCH', `/api/cart/items/${Number(id)}`, { qty }), id);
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

  const isSoldOut = useCallback((id: string) => refusalIsFresh(soldOut[id]), [soldOut]);
  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((n, i) => n + i.qty, 0);
    const subtotal = summary ? summary.totals.grand_paise / 100 : items.reduce((n, i) => n + i.qty * i.price, 0);
    return {
      items, count, subtotal, ready, mode, syncing, summary,
      add, setQty, remove, clear, applyCoupon, removeCoupon, refresh: init,
      drawerOpen, openDrawer: () => setDrawerOpen(true), closeDrawer: () => setDrawerOpen(false),
      notice, clearNotice, isSoldOut,
    };
  }, [items, ready, mode, syncing, summary, add, setQty, remove, clear, applyCoupon, removeCoupon, init, drawerOpen, notice, clearNotice, isSoldOut]);

  return (
    <CartContext.Provider value={value}>
      {children}
      <CartNotice />
    </CartContext.Provider>
  );
}

/**
 * A single transient toast for the cart's own messages — chiefly the server's reason for refusing a
 * tap ("This product is currently out of stock"). Mirrors the New App's `useHomeNotice` toast so the
 * + never looks like it "did nothing". Auto-dismisses; polite live region so it is announced.
 */
function CartNotice() {
  const { notice, clearNotice } = useCart();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 3200);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
    >
      {notice ? (
        <div
          role="status"
          className="pointer-events-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center text-[13px] font-medium text-white shadow-hover"
        >
          {notice}
        </div>
      ) : null}
    </div>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within <CartProvider>');
  return ctx;
}
