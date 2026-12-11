'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { SetMobileTitle } from '@/lib/mobile-header';
import { OrderDetailView } from '@/components/account/OrderDetailView';
import type { OrderDetail } from '@/lib/orders-api';

/**
 * Order Detail (Option A). Identity comes from the server session (the browser never sees the token);
 * the BFF `/api/orders/[id]` scopes to the token owner. Read-only in Step 1 — no reorder, no resume.
 */
type S = 'loading' | 'guest' | 'ready' | 'notfound' | 'offline' | 'error';

export default function OrderDetailPage({ params }: { params: { id: string } }) {
  const id = params.id;
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<S>('loading');
  const [detail, setDetail] = useState<OrderDetail | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (r.status === 401) return setState('guest');
      if (r.status === 404) return setState('notfound');
      const j = await r.json().catch(() => ({}));
      if (!j?.ok) return setState('error');
      setDetail(j.data.detail as OrderDetail);
      setState('ready');
    } catch {
      setState(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Order detail is authed data; re-check on a bfcache Back/Forward restore (AKT-V2-P1-09).
  useRevalidateOnRestore(() => { void load(); });

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
      <SetMobileTitle title="Order details" />
      <nav className="mb-4 hidden items-center gap-1.5 text-xs font-semibold text-ink-muted lg:flex" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">Account</Link>
        <span>/</span>
        <Link href="/account/orders" className="hover:text-brand-700">My Orders</Link>
        <span>/</span>
        <span className="text-ink">#{id}</span>
      </nav>

      {state === 'loading' && <DetailSkeleton />}
      {state === 'guest' && (
        <Card>
          <p className="text-sm text-ink-muted">Sign in to view this order.</p>
          <button type="button" onClick={openLogin} className="mt-4 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700">Sign in</button>
        </Card>
      )}
      {state === 'notfound' && <Message title="We couldn’t find that order" sub="It may have been removed, or the link is incorrect." action={<Link href="/account/orders" className="text-sm font-semibold text-brand-700 hover:underline">Back to my orders</Link>} />}
      {state === 'offline' && <Message title="You’re offline" sub="We’ve paused — this order will load as soon as you’re reconnected. Nothing is lost." action={<RetryBtn onClick={load} />} />}
      {state === 'error' && <Message title="This order is temporarily unavailable" sub="Please try again in a moment." action={<RetryBtn onClick={load} />} />}
      {state === 'ready' && detail && <OrderDetailView detail={detail} />}
    </main>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-surface-border bg-surface p-6">{children}</div>;
}
function RetryBtn({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="rounded-lg border border-surface-border px-5 py-2.5 text-sm font-semibold text-ink hover:border-ink">Try again</button>;
}
function Message({ title, sub, action }: { title: string; sub: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-surface-border bg-surface py-16 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm px-4 text-sm text-ink-soft">{sub}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex justify-between">
        <div className="h-6 w-40 animate-pulse rounded bg-surface-alt" />
        <div className="h-6 w-24 animate-pulse rounded-full bg-surface-alt" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_minmax(300px,340px)]">
        <div className="h-64 animate-pulse rounded-2xl bg-surface-alt" />
        <div className="h-80 animate-pulse rounded-2xl bg-surface-alt" />
      </div>
    </div>
  );
}
