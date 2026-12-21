'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { formatOrderDate } from '@/lib/order-format';
import { statusTone, SUPPORT_TONE_CLASS, type SupportRequest } from '@/lib/support-domain';
import { SetMobileTitle } from '@/lib/mobile-header';

/**
 * My Support Requests (Phase 1, read-only) — the customer's tickets from /api/support
 * (api-support-requests), newest first, up to 20 (no paging). Keyed off the cart login mode so a modal
 * sign-in loads the list with no refresh. Tap a row → request detail.
 */
type State = 'loading' | 'guest' | 'ready' | 'error';
const LIMIT = 20;

export default function SupportRequestsPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<State>('loading');
  const [requests, setRequests] = useState<SupportRequest[]>([]);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/support', { cache: 'no-store' });
      if (r.status === 401) return setState('guest');
      const j = await r.json().catch(() => ({}));
      if (!j?.ok || !j.data) return setState('error');
      setRequests(j.data.requests ?? []);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  // Trust the authed endpoint (401 → 'guest'), not the stale cart `mode`, so a sign-in on another
  // screen never leaves this showing "Sign in". `mode` stays a dep to re-sync on login/logout.
  useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, mode, load]);

  // Re-check the session on a bfcache Back/Forward restore so a signed-out viewer can't be shown
  // restored support tickets (AKT-V2-P1-09).
  useRevalidateOnRestore(() => { void load(); });

  return (
    <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
      <SetMobileTitle title="My support requests" />
      <div className="hidden sm:block">
        <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
          <Link href="/account" className="hover:text-brand-700">My Account</Link>
          <span>/</span>
          <Link href="/account/support" className="hover:text-brand-700">Help &amp; Support</Link>
          <span>/</span>
          <span className="text-ink-soft">My requests</span>
        </nav>
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">My support requests</h1>
      </div>

      {state === 'loading' && (
        <div className="mt-6 space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}
        </div>
      )}

      {state === 'guest' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to see your support requests.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {state === 'error' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Your support requests could not be loaded.</p>
          <button onClick={load} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {state === 'ready' && requests.length === 0 && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-base font-semibold text-ink">No support requests yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">When you raise a request, it&apos;ll appear here with its status and our replies.</p>
          <Link href="/account/support" className="mt-5 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Back to Help &amp; Support</Link>
        </div>
      )}

      {state === 'ready' && requests.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {requests.map((r) => (
              <li key={r.ref}>
                <Link href={`/account/support/requests/${encodeURIComponent(r.ref)}`} className="group block rounded-card border border-surface-border bg-surface p-4 transition hover:border-ink/20 hover:shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-bold text-ink">{r.category || 'Support request'}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${SUPPORT_TONE_CLASS[statusTone(r.status)]}`}>{r.status || 'Open'}</span>
                    </div>
                    <span className="text-xs text-ink-muted">{r.ref}{r.date ? ` · ${formatOrderDate(r.date, false)}` : ''}</span>
                  </div>
                  {r.message && <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{r.message}</p>}
                </Link>
              </li>
            ))}
          </ul>
          {requests.length >= LIMIT && (
            <p className="mt-4 text-center text-xs text-ink-muted">Showing your {LIMIT} most recent requests.</p>
          )}
        </>
      )}
    </div>
  );
}
