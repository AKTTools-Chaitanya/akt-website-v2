'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { formatOrderDate } from '@/lib/order-format';
import { statusTone, SUPPORT_TONE_CLASS, type SupportRequest } from '@/lib/support-domain';

/**
 * Support request detail (Phase 1, read-only) — reads the inbox (/api/support) and selects by `ref`
 * (no per-ticket endpoint, matching the New App). Shows the case, the message, the related order link,
 * attachments (with a preview), and the read-only conversation thread (customer + agent replies).
 * Follow-up / reopen arrive in Phase 3.
 */
type State = 'loading' | 'guest' | 'error' | 'missing' | 'ready';

export default function SupportRequestDetailPage() {
  const params = useParams<{ ref: string }>();
  const ref = decodeURIComponent(String(params?.ref ?? ''));
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<State>('loading');
  const [req, setReq] = useState<SupportRequest | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/support', { cache: 'no-store' });
      if (r.status === 401) return setState('guest');
      const j = await r.json().catch(() => ({}));
      if (!j?.ok || !j.data) return setState('error');
      const found = (j.data.requests as SupportRequest[] | undefined)?.find((x) => x.ref === ref) ?? null;
      if (!found) return setState('missing');
      setReq(found);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [ref]);

  useEffect(() => {
    if (!ready) return;
    if (mode === 'server') void load();
    else setState('guest');
  }, [ready, mode, load]);

  const Breadcrumb = (
    <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
      <Link href="/account/support" className="hover:text-brand-700">Help &amp; Support</Link>
      <span>/</span>
      <Link href="/account/support/requests" className="hover:text-brand-700">My requests</Link>
      <span>/</span>
      <span className="text-ink-soft">{ref}</span>
    </nav>
  );

  return (
    <div className="container-x py-8">
      {Breadcrumb}

      {state === 'loading' && <div className="mt-2 space-y-4">{[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}</div>}

      {state === 'guest' && (
        <div className="rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to view this request.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {state === 'error' && (
        <div className="rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">This request could not be loaded.</p>
          <button onClick={load} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {state === 'missing' && (
        <div className="rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-base font-semibold text-ink">We couldn&apos;t find that request</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">It may have been raised on another account.</p>
          <Link href="/account/support/requests" className="mt-5 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Back to my requests</Link>
        </div>
      )}

      {state === 'ready' && req && (
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">{req.category || 'Support request'}</h1>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${SUPPORT_TONE_CLASS[statusTone(req.status)]}`}>{req.status || 'Open'}</span>
            </div>
            <p className="mt-1 text-xs text-ink-muted">{req.ref}{req.date ? ` · Raised ${formatOrderDate(req.date)}` : ''}</p>
          </div>

          {/* Your request */}
          <section className="rounded-card border border-surface-border bg-surface p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Your request</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{req.message || '—'}</p>
            {req.orderId && (
              <Link href={`/account/orders/${encodeURIComponent(req.orderId)}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-700">
                Related order #{req.orderId} <span aria-hidden>›</span>
              </Link>
            )}
          </section>

          {/* Attachments */}
          {req.attachments.length > 0 && (
            <section className="rounded-card border border-surface-border bg-surface p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Attachments</h2>
              <div className="mt-3 flex flex-wrap gap-3">
                {req.attachments.map((src, i) => (
                  <button key={i} type="button" onClick={() => setPreview(src)} className="h-20 w-20 overflow-hidden rounded-lg border border-surface-border bg-surface-alt" aria-label={`Open attachment ${i + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Attachment ${i + 1}`} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Conversation (read-only) */}
          {req.replies.length > 0 && (
            <section className="rounded-card border border-surface-border bg-surface p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Conversation</h2>
              <ol className="mt-3 space-y-3">
                {req.replies.map((m, i) => {
                  const mine = m.author === 'customer';
                  return (
                    <li key={i} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? 'bg-brand-50 text-ink' : 'bg-surface-alt text-ink'}`}>
                        <div className={`text-[11px] font-semibold ${mine ? 'text-brand-700' : 'text-ink-muted'}`}>{mine ? 'You' : (m.by || 'AKT Team')}</div>
                        <div className="mt-0.5 whitespace-pre-wrap text-sm">{m.message}</div>
                        {m.date && <div className="mt-1 text-[11px] text-ink-muted">{formatOrderDate(m.date)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <p className="text-xs text-ink-muted">Our support team will reply to the email and phone number on your account.</p>
        </div>
      )}

      {/* Attachment preview */}
      {preview && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/80 p-4" onClick={() => setPreview(null)} role="dialog" aria-modal="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Attachment preview" className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain" />
          <button type="button" onClick={() => setPreview(null)} aria-label="Close preview" className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}
