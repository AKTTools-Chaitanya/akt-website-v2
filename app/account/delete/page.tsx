'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { formatINR } from '@/lib/price';
import { deletionBlockedTitle, type DeletionRequestResult } from '@/lib/account-deletion-domain';

/**
 * Delete account — G3.7 Phase 1 (request side only). Mirrors the New App DeleteAccountScreen's
 * `explain` and `blocked` views and sends the OTP via the BFF (POST /api/account/deletion/request →
 * api-request-account-deletion). It deliberately STOPS at "code sent": OTP verification, the typed
 * DELETE confirmation, the actual deletion and session teardown arrive in later phases.
 *
 * Nothing about eligibility is decided here — the backend owns the feature flag and every gate, and
 * this screen only renders the server's answer (blocked / unavailable / rate_limited / sent).
 */
type Load = 'loading' | 'guest' | 'ready';
type View = 'explain' | 'blocked' | 'sent';

const RETAINED = 'orders, invoices, GST records and payment history';

export default function DeleteAccountPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();

  const [load, setLoad] = useState<Load>('loading');
  const [view, setView] = useState<View>('explain');
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);   // unavailable / rate_limited — a plain answer, not a fault
  const [error, setError] = useState<string | null>(null);     // transport / unexpected — recoverable
  const [blocked, setBlocked] = useState<Extract<DeletionRequestResult, { kind: 'blocked' }> | null>(null);
  const [sent, setSent] = useState<{ maskedPhone: string; expiresIn: number } | null>(null);

  useEffect(() => {
    if (!ready) return;
    setLoad(mode === 'server' ? 'ready' : 'guest');
  }, [ready, mode]);

  // Only on an explicit Continue — never on mount/page-load.
  const start = useCallback(async () => {
    if (inFlight.current || sending) return;
    inFlight.current = true;
    setSending(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/account/deletion/request', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      if (res.status === 401) { setLoad('guest'); return; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j?.ok) {
        setError(typeof j?.message === 'string' && j.message ? j.message : 'Your request could not be sent right now. Please try again.');
        return;
      }
      const d = j.data as DeletionRequestResult;
      if (d.kind === 'blocked') { setBlocked(d); setView('blocked'); return; }
      if (d.kind === 'unavailable' || d.kind === 'rate_limited') { setNotice(d.message || 'Account deletion is not available right now.'); return; }
      // sent | already — the code has been sent; the code-entry + confirmation step arrives in Phase 2.
      setSent({ maskedPhone: d.kind === 'sent' ? d.maskedPhone : '', expiresIn: d.kind === 'sent' ? d.expiresIn : 0 });
      setView('sent');
    } catch {
      setError('Your request could not be sent right now. Please try again.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }, [sending]);

  const minutes = sent && sent.expiresIn > 0 ? Math.max(1, Math.round(sent.expiresIn / 60)) : 10;

  return (
    <div className="container-x py-8">
      <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">Delete account</span>
      </nav>

      {load === 'loading' && <div className="mt-2 h-40 animate-pulse rounded-card border border-surface-border bg-surface-alt" />}

      {load === 'guest' && (
        <div className="rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to manage your account.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {load === 'ready' && (
        <div className="max-w-xl">
          <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">Delete account</h1>

          {/* explain */}
          {view === 'explain' && (
            <div className="mt-4 space-y-4">
              {notice && (
                <div className="rounded-card border border-surface-border bg-surface-alt p-4" data-testid="delete-notice">
                  <p className="text-sm text-ink-soft">{notice}</p>
                </div>
              )}
              <section className="rounded-card border border-surface-border bg-surface p-5">
                <p className="text-sm text-ink">
                  This permanently deletes your profile, addresses, cart and wishlist. It cannot be undone,
                  and signing up again with the same number creates a new, empty account.
                </p>
                <p className="mt-3 text-xs text-ink-muted">
                  We keep {RETAINED}, because we are required to. Our privacy policy explains for how long.
                </p>
              </section>
              {error && <p className="text-sm text-danger" role="alert" data-testid="delete-error">{error}</p>}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void start()}
                  disabled={sending}
                  data-testid="btn-delete-continue"
                  className="inline-flex items-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? 'Please wait…' : 'Continue'}
                </button>
                <Link href="/account" className="inline-flex items-center rounded-xl px-4 py-3 text-sm font-semibold text-ink-soft transition hover:text-ink" data-testid="btn-delete-cancel">
                  Cancel
                </Link>
              </div>
            </div>
          )}

          {/* blocked — money / fulfilment gate, from the server */}
          {view === 'blocked' && blocked && (
            <div className="mt-4 space-y-4" data-testid="delete-blocked">
              <section className="rounded-card border border-signal/30 bg-signal-soft/40 p-5">
                <div className="flex items-start gap-3">
                  <svg className="mt-0.5 h-5 w-5 shrink-0 text-signal" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{deletionBlockedTitle(blocked.reason)}</p>
                    {typeof blocked.walletBalance === 'number' && blocked.walletBalance > 0 && (
                      <p className="mt-1 text-xl font-bold text-ink" data-testid="delete-blocked-amount">{formatINR(blocked.walletBalance)}</p>
                    )}
                    {blocked.message && <p className="mt-1 text-sm text-ink-soft">{blocked.message}</p>}
                    {blocked.orderIds && blocked.orderIds.length > 0 && (
                      <p className="mt-2 text-xs text-ink-muted">Order{blocked.orderIds.length > 1 ? 's' : ''}: {blocked.orderIds.join(', ')}</p>
                    )}
                  </div>
                </div>
              </section>
              <div className="flex items-center gap-2">
                <Link href="/account" className="inline-flex items-center rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink" data-testid="btn-delete-blocked-dismiss">Not now</Link>
                <Link href="/contact-us" className="inline-flex items-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700" data-testid="btn-delete-support">Get help</Link>
              </div>
            </div>
          )}

          {/* sent — Phase 1 stop: the code has been sent; verification + confirmation land in Phase 2 */}
          {view === 'sent' && (
            <div className="mt-4 space-y-4" data-testid="delete-sent">
              <section className="rounded-card border border-surface-border bg-surface p-5">
                <p className="text-sm font-semibold text-ink">Check your phone</p>
                <p className="mt-1 text-sm text-ink-soft">
                  We&apos;ve sent a 6-digit code{sent?.maskedPhone ? ` to ${sent.maskedPhone}` : ' to your registered number'}. It expires in about {minutes} minute{minutes === 1 ? '' : 's'}.
                </p>
                <p className="mt-3 text-xs text-ink-muted">You&apos;ll enter the code and confirm the deletion in the next step.</p>
              </section>
              <Link href="/account" className="inline-flex items-center rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink" data-testid="btn-delete-sent-back">Back to account</Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
