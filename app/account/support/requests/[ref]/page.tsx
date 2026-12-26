'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { formatOrderDate } from '@/lib/order-format';
import { SetMobileTitle } from '@/lib/mobile-header';
import {
  statusTone, SUPPORT_TONE_CLASS, supportComposerMode, validateComposerMessage,
  makeSingleFlight, MAX_SUPPORT_MESSAGE, type SupportRequest,
} from '@/lib/support-domain';
import { submitSupportMutation } from '@/lib/support-client';

/**
 * Support request detail (Phase 1 read + Phase 3 conversation) — reads the inbox (/api/support) and
 * selects by `ref` (no per-ticket endpoint, matching the New App). Shows the case, the message, the
 * related order link, attachments (with a preview) and the conversation thread, and lets the customer
 * add a follow-up or reopen an ended request (api-support-follow-up / api-support-reopen via the BFF).
 *
 * The three affordances come straight from the New App RequestDetailScreen:
 *  - live request        → "Follow up on this request"
 *  - ended + canReopen   → "Reopen this request"
 *  - ended + !canReopen  → an honest dead-end (no composer: a message there reaches no worklist)
 * Reopen is doubly guarded (ended AND the server's strict canReopen), so "In review" never offers it.
 * After any successful mutation the inbox is re-read so the status pill, canReopen and the conversation
 * come from the server — the screen never guesses its own outcome.
 */
type State = 'loading' | 'guest' | 'error' | 'missing' | 'ready';

export default function SupportRequestDetailPage() {
  const params = useParams<{ ref: string }>();
  const ref = decodeURIComponent(String(params?.ref ?? ''));
  const { mode: cartMode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [state, setState] = useState<State>('loading');
  const [req, setReq] = useState<SupportRequest | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // Composer (follow-up / reopen)
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentKind, setSentKind] = useState<'sent' | 'reopened' | null>(null);
  // Synchronous single-flight latch (makeSingleFlight is unit-tested): two taps in one tick must not
  // post twice. `busy` flips before the await, so a second tap is dropped while the first is in flight.
  const flight = useRef(makeSingleFlight()).current;

  const load = useCallback(async (silent = false) => {
    if (!silent) setState('loading');
    try {
      const r = await fetch('/api/support', { cache: 'no-store' });
      if (r.status === 401) { if (!silent) setState('guest'); return; }
      const j = await r.json().catch(() => ({}));
      if (!j?.ok || !j.data) { if (!silent) setState('error'); return; }
      const found = (j.data.requests as SupportRequest[] | undefined)?.find((x) => x.ref === ref) ?? null;
      if (!found) { if (!silent) setState('missing'); return; }
      setReq(found);
      setState('ready');
    } catch {
      if (!silent) setState('error');
    }
  }, [ref]);

  // Trust the authed endpoint (401 → 'guest'), not the stale cart `mode`, so a sign-in on another
  // screen never leaves this showing "Sign in". `cartMode` stays a dep to re-sync on login/logout.
  useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, cartMode, load]);

  // Re-check the session on a bfcache Back/Forward restore so a signed-out viewer can't be shown a
  // restored support conversation (AKT-V2-P1-09).
  useRevalidateOnRestore(() => { void load(); });

  const send = useCallback(async () => {
    if (!req) return;
    const composer = supportComposerMode(req.status, req.canReopen);
    // Empty is not a message; a dead-end has no composer; a tap while one is in flight is dropped.
    if (composer === 'closed' || !validateComposerMessage(draft).ready || flight.busy) return;
    setSending(true);
    setSendError(null);
    // submitSupportMutation re-reads the inbox on success (best-effort) so status/canReopen/thread
    // come from the server; a refresh failure never turns a real success into a reported failure.
    const outcome = await flight.run(() =>
      submitSupportMutation({ ref: req.ref, mode: composer, message: draft.trim(), refresh: () => load(true) }),
    );
    setSending(false);
    if (!outcome) return; // a concurrent tap was dropped by the single-flight latch
    if (!outcome.ok) {
      // The server's own wording; the composer stays open and the draft is kept so it can be retried.
      setSendError(outcome.error);
      return;
    }
    setSentKind(outcome.kind); // the server's outcome: 'reopened' only when it really reopened
    setDraft('');
    setComposerOpen(false);
  }, [req, draft, load, flight]);

  const Breadcrumb = (
    <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
      <Link href="/account/support" className="hover:text-brand-700">Help &amp; Support</Link>
      <span>/</span>
      <Link href="/account/support/requests" className="hover:text-brand-700">My requests</Link>
      <span>/</span>
      <span className="text-ink-soft">{ref}</span>
    </nav>
  );

  const composer = req ? supportComposerMode(req.status, req.canReopen) : 'followup';
  const canSend = validateComposerMessage(draft).ready && !sending;

  return (
    <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
      <SetMobileTitle title="Support request" />
      <div className="hidden sm:block">{Breadcrumb}</div>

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
          <button onClick={() => void load()} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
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
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${SUPPORT_TONE_CLASS[statusTone(req.status)]}`} data-testid="detail-status">{req.status || 'Open'}</span>
            </div>
            <p className="mt-1 text-xs text-ink-muted" data-testid="detail-ref">{req.ref}{req.date ? ` · Raised ${formatOrderDate(req.date)}` : ''}</p>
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

          {/* Conversation */}
          {req.replies.length > 0 && (
            <section className="rounded-card border border-surface-border bg-surface p-5" data-testid="detail-conversation">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Conversation</h2>
              <ol className="mt-3 space-y-3">
                {req.replies.map((m, i) => {
                  const mine = m.author === 'customer';
                  return (
                    <li key={i} className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid={`reply-${i}`}>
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

          {/* Follow up / reopen */}
          {composer === 'closed' ? (
            <section className="flex items-start gap-2.5 rounded-card border border-surface-border bg-surface-alt p-4" data-testid="reopen-closed-notice">
              <svg className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
              <p className="text-sm text-ink-soft">
                This request is finished and can no longer be reopened. If you still need help, please{' '}
                <Link href="/account/support/new" className="font-semibold text-brand hover:text-brand-700">raise a new request</Link>.
              </p>
            </section>
          ) : composerOpen ? (
            <section className="rounded-card border border-surface-border bg-surface p-5" data-testid="followup-composer">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{composer === 'reopen' ? 'Reopen this request' : 'Follow up'}</h2>
              {composer === 'reopen' && (
                <p className="mt-1 text-xs text-ink-muted" data-testid="reopen-hint">Tell us what is still wrong. This request goes back to our support team.</p>
              )}
              <textarea
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setSendError(null); }}
                maxLength={MAX_SUPPORT_MESSAGE}
                rows={4}
                disabled={sending}
                placeholder={composer === 'reopen' ? 'What is still wrong?' : 'Add a message to this request…'}
                aria-label={composer === 'reopen' ? 'Reopen message' : 'Follow-up message'}
                data-testid="followup-input"
                className="mt-3 w-full resize-y rounded-xl border border-surface-border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-ink/40 disabled:opacity-60"
              />
              {sendError && <p className="mt-2 text-sm text-danger" role="alert" data-testid="followup-error">{sendError}</p>}
              <div className="mt-3 flex items-center gap-2">
                <button
                  onClick={() => void send()}
                  disabled={!canSend}
                  data-testid="followup-send"
                  className="inline-flex items-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? 'Sending…' : (composer === 'reopen' ? 'Reopen request' : 'Send')}
                </button>
                <button
                  onClick={() => { setComposerOpen(false); setSendError(null); }}
                  disabled={sending}
                  data-testid="followup-cancel"
                  className="inline-flex items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-ink-soft transition hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </section>
          ) : (
            <button
              onClick={() => { setComposerOpen(true); setSendError(null); setSentKind(null); }}
              data-testid={composer === 'reopen' ? 'btn-reopen' : 'btn-follow-up'}
              className="inline-flex items-center gap-2 rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink"
            >
              {composer === 'reopen' ? 'Reopen this request' : 'Follow up on this request'}
            </button>
          )}

          {sentKind && (
            <div className="flex items-center gap-2 rounded-card bg-success-soft px-4 py-3 text-sm text-success" data-testid="followup-sent">
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
              <span>{sentKind === 'reopened' ? 'Request reopened. Our team will look at it again and reply here.' : 'Message sent. Our team will reply to this request.'}</span>
            </div>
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
