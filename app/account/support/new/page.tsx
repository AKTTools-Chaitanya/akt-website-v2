'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { formatINR } from '@/lib/price';
import type { OrderSummary } from '@/lib/orders-api';
import { SetMobileTitle } from '@/lib/mobile-header';
import {
  visibleGroups, validateSupportForm, validatePhoto, MAX_PHOTOS, makeSingleFlight,
  type SupportCategory, type SupportGroup,
} from '@/lib/support-domain';

/**
 * Get Support (G3.6 Phase 2) — the create journey as a single desktop page with inline steps
 * (category → issue → form → success). Categories/groups are server-driven (GET /api/support), order
 * selection reuses /api/orders, submission posts multipart to /api/support (api-customer-support). No
 * subject/identity is collected; a double-submit is blocked; server errors (incl. ORDER_REQUIRED) are
 * shown verbatim.
 */
type Step = 'category' | 'issue' | 'form' | 'success';

export default function NewSupportPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();

  const [load, setLoad] = useState<'loading' | 'ready' | 'guest' | 'error'>('loading');
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [groups, setGroups] = useState<SupportGroup[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);

  const [step, setStep] = useState<Step>('category');
  const [group, setGroup] = useState<SupportGroup | null>(null); // the chosen multi-issue group (for Change)
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reference, setReference] = useState('');

  const flight = useRef(makeSingleFlight());
  const fileInput = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    setLoad('loading');
    try {
      const [sRes, oRes] = await Promise.all([
        fetch('/api/support', { cache: 'no-store' }),
        fetch('/api/orders', { cache: 'no-store' }),
      ]);
      if (sRes.status === 401) { setLoad('guest'); return; }
      const sj = await sRes.json().catch(() => ({}));
      if (!sj?.ok || !sj.data) { setLoad('error'); return; }
      setCategories(sj.data.categories ?? []);
      setGroups(sj.data.groups ?? []);
      const oj = await oRes.json().catch(() => ({}));
      if (oj?.ok && oj.data) setOrders(oj.data.orders ?? []);
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, []);

  // Trust the authed endpoint (401 → 'guest'), not the stale cart `mode`, so a sign-in on another
  // screen never leaves this showing "Sign in". `mode` stays a dep to re-sync on login/logout.
  useEffect(() => {
    if (!ready) return;
    void loadData();
  }, [ready, mode, loadData]);

  // Re-check the session on a bfcache Back/Forward restore (this page shows the user's orders for the
  // complaint picker) so a signed-out viewer can't be shown restored authed data (AKT-V2-P1-09).
  useRevalidateOnRestore(() => { void loadData(); });

  const chosen = useMemo(() => categories.find((c) => c.code === code) ?? null, [categories, code]);
  const { ready: formReady, messageError, orderError } = validateSupportForm(chosen, { message, orderId }, touched);
  const labelFor = (c: string) => categories.find((x) => x.code === c)?.label ?? c;

  function pickGroup(g: SupportGroup) {
    if (g.codes.length === 1) { setGroup(null); setCode(g.codes[0]); setStep('form'); }
    else { setGroup(g); setStep('issue'); }
  }
  function pickIssue(c: string) { setCode(c); setStep('form'); }
  function changeCategory() { setTouched(false); setStep(group && group.codes.length > 1 ? 'issue' : 'category'); }

  function onFiles(list: FileList | null) {
    if (!list) return;
    setPhotoError(null);
    const incoming = Array.from(list);
    const next = [...photos];
    for (const f of incoming) {
      if (next.length >= MAX_PHOTOS) { setPhotoError(`You can attach up to ${MAX_PHOTOS} photos.`); break; }
      const err = validatePhoto({ type: f.type, size: f.size });
      if (err) { setPhotoError(err); continue; }
      if (!next.some((p) => p.name === f.name && p.size === f.size)) next.push(f);
    }
    setPhotos(next.slice(0, MAX_PHOTOS));
    if (fileInput.current) fileInput.current.value = '';
  }
  const removePhoto = (i: number) => setPhotos((p) => p.filter((_, idx) => idx !== i));

  async function submit() {
    setTouched(true);
    if (!chosen || !formReady) return;
    setSubmitError(null);
    await flight.current.run(async () => {
      setSubmitting(true);
      try {
        const fd = new FormData();
        fd.append('category', chosen.code);
        fd.append('subject', chosen.label); // server requires a subject; we use the issue label
        fd.append('message', message.trim());
        if (orderId) fd.append('order_id', orderId);
        photos.slice(0, MAX_PHOTOS).forEach((f, i) => fd.append(`img${i}`, f, f.name || `photo-${i}.jpg`));
        const r = await fetch('/api/support', { method: 'POST', body: fd });
        const j = await r.json().catch(() => ({}));
        if (!j?.ok || !j.data) { setSubmitError(j?.message || 'Your request could not be sent. Please try again.'); return; }
        setReference(j.data.reference || '');
        setStep('success');
      } catch {
        setSubmitError('Your request could not be sent. Please try again.');
      } finally {
        setSubmitting(false);
      }
    });
  }

  const Breadcrumb = (
    <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
      <Link href="/account/support" className="hover:text-brand-700">Help &amp; Support</Link>
      <span>/</span>
      <span className="text-ink-soft">Get support</span>
    </nav>
  );

  return (
    <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
      <SetMobileTitle title="Get support" />
      <div className="hidden sm:block">
        {Breadcrumb}
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">Get support</h1>
      </div>

      {load === 'loading' && <div className="mt-6 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}</div>}

      {load === 'guest' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to raise a support request.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {load === 'error' && (
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Support is temporarily unavailable.</p>
          <button onClick={loadData} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}

      {load === 'ready' && step === 'category' && (
        <section className="mt-6">
          <p className="text-sm text-ink-muted">What is this about? Choose the option that best describes your issue.</p>
          {visibleGroups(groups).length === 0 ? (
            <p className="mt-6 text-sm text-ink-soft">Support categories are unavailable right now. Please try again later.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibleGroups(groups).map((g) => (
                <li key={g.title}>
                  <button onClick={() => pickGroup(g)} className="group flex w-full items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-4 text-left transition hover:border-ink/20 hover:shadow-card">
                    <span><span className="block text-sm font-semibold text-ink">{g.title}</span>{g.subtitle && <span className="block text-xs text-ink-muted">{g.subtitle}</span>}</span>
                    <span aria-hidden className="text-ink-muted transition group-hover:translate-x-0.5">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {load === 'ready' && step === 'issue' && group && (
        <section className="mt-6">
          <button onClick={() => setStep('category')} className="mb-3 text-sm font-semibold text-ink-soft hover:text-ink">‹ Back</button>
          <p className="text-sm text-ink-muted">Select the issue — {group.title}</p>
          <ul className="mt-4 space-y-3">
            {group.codes.map((c) => (
              <li key={c}>
                <button onClick={() => pickIssue(c)} className="group flex w-full items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-4 text-left transition hover:border-ink/20 hover:shadow-card">
                  <span className="text-sm font-semibold text-ink">{labelFor(c)}</span>
                  <span aria-hidden className="text-ink-muted transition group-hover:translate-x-0.5">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {load === 'ready' && step === 'form' && chosen && (
        <section className="mt-6 max-w-2xl space-y-5">
          {/* Chosen category */}
          <div className="flex items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-4">
            <div><span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Issue</span><span className="block text-sm font-semibold text-ink">{chosen.label}</span></div>
            <button onClick={changeCategory} className="text-sm font-semibold text-brand hover:text-brand-700">Change</button>
          </div>

          {/* Order */}
          <div>
            <label htmlFor="support-order" className="mb-1.5 block text-sm font-semibold text-ink">{chosen.orderRequired ? 'Which order is this about?' : 'Order (optional)'}</label>
            <select id="support-order" value={orderId ?? ''} onChange={(e) => setOrderId(e.target.value || null)}
              className={`w-full rounded-xl border bg-surface px-3 py-3 text-sm text-ink outline-none transition ${orderError ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/15' : 'border-surface-border focus:border-ink focus:ring-2 focus:ring-ink/10'}`}>
              <option value="">{orders.length ? 'Select an order' : 'No orders found'}</option>
              {orders.map((o) => <option key={o.id} value={o.id}>#{o.id} · {o.leadItem} · {formatINR(o.total)}</option>)}
            </select>
            {orderError && <p className="mt-1 text-sm text-danger">{orderError}</p>}
          </div>

          {/* Message */}
          <div>
            <label htmlFor="support-message" className="mb-1.5 block text-sm font-semibold text-ink">Tell us more</label>
            <textarea id="support-message" rows={5} value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the issue…"
              className={`w-full rounded-xl border bg-surface px-3 py-3 text-sm text-ink outline-none transition ${messageError ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/15' : 'border-surface-border focus:border-ink focus:ring-2 focus:ring-ink/10'}`} />
            {messageError && <p className="mt-1 text-sm text-danger">{messageError}</p>}
          </div>

          {/* Photos */}
          <div>
            <span className="mb-1.5 block text-sm font-semibold text-ink">Photos (optional)</span>
            <div className="flex flex-wrap items-center gap-3">
              {photos.map((f, i) => (
                <span key={i} className="relative h-20 w-20 overflow-hidden rounded-lg border border-surface-border bg-surface-alt">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={URL.createObjectURL(f)} alt={f.name} className="h-full w-full object-cover" />
                  <button type="button" onClick={() => removePhoto(i)} aria-label="Remove photo" className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink/70 text-white">×</button>
                </span>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button type="button" onClick={() => fileInput.current?.click()} className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-surface-border text-2xl text-ink-muted hover:border-brand hover:text-brand">+</button>
              )}
              <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => onFiles(e.target.files)} />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">Up to {MAX_PHOTOS} photos, 5 MB each.</p>
            {photoError && <p className="mt-1 text-sm text-danger">{photoError}</p>}
          </div>

          {submitError && <p className="text-sm text-danger" role="alert">{submitError}</p>}

          <div className="flex items-center gap-3">
            <button onClick={submit} disabled={submitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
            <Link href="/account/support" className="text-sm font-semibold text-ink-soft hover:text-ink">Cancel</Link>
          </div>
          <p className="text-xs text-ink-muted">We&apos;ll reply to the email and phone number on your account.</p>
        </section>
      )}

      {step === 'success' && (
        <section className="mt-6 max-w-xl rounded-card border border-surface-border bg-surface p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6L9 17l-5-5" /></svg>
          </span>
          <h2 className="mt-4 text-lg font-bold text-ink">Request raised successfully</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">Your support request has been created. Keep this reference for any follow-up.</p>
          <p className="mt-4 text-xl font-black tracking-tight text-ink">{reference || '—'}</p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link href="/account/support/requests" className="rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">View my requests</Link>
            <Link href="/account/support" className="rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Done</Link>
          </div>
        </section>
      )}
    </div>
  );
}
