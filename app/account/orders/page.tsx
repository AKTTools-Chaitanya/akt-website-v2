'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { formatINR } from '@/lib/price';
import type { OrderSummary } from '@/lib/orders-api';
import { StatusBadge } from '@/components/account/StatusBadge';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';

/**
 * My Orders — the signed-in customer's past orders (api-my-orders via /api/orders), newest first,
 * each with Buy again (api-reorder). Identity comes from the server session; the browser never sees
 * the token. "Buy again" replaces the cart, so it confirms the consequence first (like the app).
 */
type State = 'loading' | 'guest' | 'ready' | 'error';

function fmtDate(s: string): string {
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function OrdersPage() {
  const router = useRouter();
  const { refresh, mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<State>('loading');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/orders', { cache: 'no-store' });
      if (r.status === 401) return setState('guest');
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) {
        setErr(j?.message || 'Your orders are temporarily unavailable.');
        return setState('error');
      }
      setOrders(j.data.orders ?? []);
      setState('ready');
    } catch {
      setErr('Your orders are temporarily unavailable.');
      setState('error');
    }
  }, []);

  // Key off the cart's login mode (the app's sign-in signal) so signing in via the modal re-loads the
  // orders without a page refresh, and signing out drops back to the guest prompt.
  // Trust the authed endpoint, not the cart's `mode`: `load()` already reports a 401 as 'guest', so
  // always attempt it. Keying off `mode === 'server'` showed "Sign in" on a live session whenever `mode`
  // was a stale 'guest' (a sign-in on another screen, or a bfcache restore). `mode` stays a dep so a
  // modal login/logout still re-syncs immediately.
  useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, mode, load]);

  // bfcache Back/Forward restores frozen state without re-mounting; re-fetch so a revoked session
  // re-gates (a 401 → guest) instead of showing restored authed orders (G3.7 Phase 3, req 6).
  useRevalidateOnRestore(() => { void load(); });

  const doReorder = async (id: string) => {
    setBusyId(id);
    setErr(null);
    try {
      const r = await fetch('/api/orders/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: id }),
      });
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) {
        setErr(j?.message || 'Could not rebuild this order.');
        setBusyId(null);
        setConfirmId(null);
        return;
      }
      await refresh();
      router.push('/cart');
    } catch {
      setErr('Reorder is temporarily unavailable.');
      setBusyId(null);
      setConfirmId(null);
    }
  };

  return (
    <div className="container-x py-8">
      <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">My Orders</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">My Orders</h1>

      {state === 'loading' && (
        <div className="mt-6 space-y-4">
          {[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}
        </div>
      )}

      {state === 'guest' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to see your orders and reorder in one tap.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {state === 'error' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">{err}</p>
          <button onClick={load} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {state === 'ready' && orders.length === 0 && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-ink-soft">You haven&apos;t placed any orders yet.</p>
          <Link href="/categories" className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Browse products</Link>
        </div>
      )}

      {state === 'ready' && orders.length > 0 && (
        <ul className="mt-6 space-y-4">
          {orders.map((o) => (
            <li key={o.id} className="rounded-card border border-surface-border bg-surface p-4">
              <Link href={`/account/orders/${encodeURIComponent(o.id)}`} className="group block">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold text-ink">Order #{o.id}</span>
                    <StatusBadge paid={o.lane === 'paid'} stage={o.stage} />
                  </div>
                  <span className="flex items-center gap-1 text-xs text-ink-muted">
                    {fmtDate(o.placedAt)}
                    <svg className="h-4 w-4 transition group-hover:translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {o.thumbs.length > 0 ? (
                      o.thumbs.map((t, i) => (
                        <span key={i} className="relative h-12 w-12 overflow-hidden rounded-lg border border-surface-border bg-surface">
                          <Image src={t} alt="" fill sizes="48px" className="object-contain p-1" />
                        </span>
                      ))
                    ) : (
                      <span className="h-12 w-12 rounded-lg border border-surface-border bg-surface-alt" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-medium text-ink">{o.leadItem}</p>
                    {o.distinctItems > 1 && <p className="text-xs text-ink-muted">+{o.distinctItems - 1} more item{o.distinctItems - 1 === 1 ? '' : 's'}</p>}
                  </div>
                  <span className="shrink-0 text-base font-bold text-ink">{formatINR(o.total)}</span>
                </div>
              </Link>

              <div className="mt-3 flex items-center justify-between gap-3 border-t border-surface-border pt-3">
                <span className="text-xs text-ink-muted">{o.gateway ? o.gateway : ''}{o.courier ? ` · ${o.courier}` : ''}</span>
                {confirmId === o.id ? (
                  <div className="flex items-center gap-2">
                    <span className="hidden text-xs text-ink-soft sm:inline">Replaces your cart —</span>
                    <button disabled={busyId === o.id} onClick={() => doReorder(o.id)} className="rounded-lg bg-brand px-3.5 py-2 text-[13px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
                      {busyId === o.id ? 'Rebuilding…' : 'Replace & go to cart'}
                    </button>
                    <button disabled={busyId === o.id} onClick={() => setConfirmId(null)} className="rounded-lg border border-surface-border px-3 py-2 text-[13px] font-semibold text-ink">Cancel</button>
                  </div>
                ) : (
                  <button onClick={() => { setErr(null); setConfirmId(o.id); }} className="rounded-lg border border-brand px-4 py-2 text-[13px] font-bold text-brand transition hover:bg-brand hover:text-white">
                    Buy again
                  </button>
                )}
              </div>
              {confirmId === o.id && <p className="mt-2 text-xs text-ink-muted">Buy again clears your current cart and refills it with this order&apos;s items.</p>}
            </li>
          ))}
        </ul>
      )}
      {err && state === 'ready' && <p className="mt-4 text-sm text-brand-700">{err}</p>}
    </div>
  );
}
