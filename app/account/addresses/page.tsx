'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { SetMobileTitle } from '@/lib/mobile-header';
import type { Address } from '@/lib/addresses-api';
import { addressErrors, isAddressReady, effectiveDefaultId, type AddressFields } from '@/lib/address-validation';

/**
 * Address book (Option A, hardened). Pincode-first like the New App — the pincode supplies the city
 * and state (both locked) and an unrecognised one blocks the save. Field validation counts meaningful
 * characters (see lib/address-validation), and exactly ONE "Default" badge shows (effectiveDefaultId),
 * since the backend does not enforce a single default. Identity is the token owner (server-scoped).
 */
const KINDS = ['Home', 'Shop', 'Office', 'Other'] as const;
type FormState = { pincode: string; city: string; name: string; address1: string; address2: string; kind: string; is_default: boolean };
const EMPTY: FormState = { pincode: '', city: '', name: '', address1: '', address2: '', kind: 'Home', is_default: false };
type Pin = { status: 'idle' | 'checking' | 'ok' | 'bad'; state: string; cityLocked: boolean };

export default function AddressesPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false); // a non-401 failure (5xx / offline) — must NOT read as "no addresses"
  const [guest, setGuest] = useState(false); // set from the authed endpoint's 401, never the stale cart mode
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [pin, setPin] = useState<Pin>({ status: 'idle', state: '', cityLocked: false });
  const pinRef = useRef<HTMLInputElement>(null);

  const checkPincode = useCallback(async (pincode: string) => {
    if (!/^\d{6}$/.test(pincode)) { setPin({ status: 'idle', state: '', cityLocked: false }); return; }
    setPin((p) => ({ ...p, status: 'checking' }));
    try {
      const r = await fetch('/api/addresses/resolve-pincode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pincode }) });
      const j = await r.json();
      if (!r.ok || !j.ok || !j.recognised) { setPin({ status: 'bad', state: '', cityLocked: false }); return; }
      const cityLocked = Boolean(j.city);
      if (cityLocked) setForm((f) => ({ ...f, city: j.city }));
      setPin({ status: 'ok', state: j.state ?? '', cityLocked });
    } catch {
      setPin({ status: 'bad', state: '', cityLocked: false });
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    // AKT-V2-P1-08: a 5xx or a network failure must NOT fall through to the empty state ("No saved
    // addresses") — that tells a customer whose addresses merely failed to load that they have none, and
    // invites them to re-enter addresses they already have. Only a 401 means guest; everything else is an
    // error with a retry (New App AddressesScreen: error/offline branch before empty).
    try {
      const r = await fetch('/api/addresses', { cache: 'no-store' });
      if (r.status === 401) { setGuest(true); setLoading(false); return; } // backend-authoritative guest signal
      setGuest(false);
      if (!r.ok) { setLoadError(true); setLoading(false); return; }
      const j = await r.json();
      setAddresses(j.data?.addresses ?? []);
    } catch {
      setLoadError(true); // offline / network error — absence of a result is a stall, not "no addresses"
    } finally {
      setLoading(false);
    }
  }, []);

  // Trust the authed endpoint (401 → guest), not the cart's `mode`, which can freeze at 'guest' after a
  // sign-in on another screen and wrongly show "Sign in". `mode` stays a dep to re-sync on login/logout.
  useEffect(() => {
    if (!ready) return;
    void load();
  }, [ready, mode, load]);

  // A cross-document Back/Forward restores this page (addresses are PII) from bfcache without re-running
  // mount effects; re-check the session on restore so a signed-out viewer can't be shown restored data.
  useRevalidateOnRestore(() => { void load(); });

  function startAdd() {
    setForm(EMPTY); setErr(''); setShowErrors(false); setPin({ status: 'idle', state: '', cityLocked: false }); setEditing('new');
    setTimeout(() => pinRef.current?.focus(), 60);
  }
  function startEdit(a: Address) {
    setForm({ pincode: a.pincode, city: a.city, name: a.name, address1: a.address1, address2: a.address2 ?? '', kind: a.kind || 'Home', is_default: a.is_default });
    setErr(''); setShowErrors(false);
    setPin({ status: a.state ? 'ok' : 'idle', state: a.state ?? '', cityLocked: false }); // existing → pincode already resolved
    setEditing(a.id);
  }

  const fields: AddressFields = { name: form.name, line1: form.address1, line2: form.address2, city: form.city, pincode: form.pincode };
  const errors = addressErrors(fields);
  const resolved = pin.status === 'ok';
  const canSave = isAddressReady(fields, resolved);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!canSave) {
      setShowErrors(true);
      if (pin.status === 'bad') setErr('We do not recognise this pincode. Please check and try again.');
      else if (!resolved) setErr('Enter a deliverable pincode first.');
      return;
    }
    setBusy(true);
    const url = editing === 'new' ? '/api/addresses' : `/api/addresses/${editing}`;
    const method = editing === 'new' ? 'POST' : 'PATCH';
    const body = { name: form.name, address1: form.address1, address2: form.address2, city: form.city, pincode: form.pincode, is_default: form.is_default, kind: form.kind };
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok || !j.ok) { setErr(j.message || 'Could not save the address.'); return; }
    setAddresses(j.data?.addresses ?? []);
    setEditing(null);
  }

  async function mutate(url: string, method: string, id: number) {
    setBusy(true); setConfirming(null);
    const r = await fetch(url, { method });
    const j = await r.json();
    setBusy(false);
    if (r.ok && j.ok) setAddresses(j.data?.addresses ?? []);
    void id;
  }

  const effDefault = effectiveDefaultId(addresses);

  // ---- guest (the authed endpoint returned 401, not merely a stale cart mode) ----
  if (guest) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:py-20">
        <SetMobileTitle title="My Addresses" />
        <Illustration className="mx-auto mb-5" />
        <h1 className="text-xl font-semibold text-ink">Your addresses</h1>
        <p className="mt-2 text-sm text-ink-muted">Sign in to manage your delivery addresses.</p>
        <button onClick={openLogin} className="mt-6 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700">Sign in</button>
      </main>
    );
  }

  const showForm = editing !== null;
  const showEmpty = !loading && !loadError && !showForm && addresses.length === 0;
  const showError = !loading && loadError && !showForm && addresses.length === 0; // keep any already-loaded list visible

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-24 pt-4 sm:py-8">
      <SetMobileTitle title="My Addresses" />
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="hidden text-2xl font-black tracking-tight text-ink sm:block">My Addresses</h1>
        {!showForm && addresses.length > 0 && (
          <button onClick={startAdd} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
            <PlusIcon /> Add new address
          </button>
        )}
      </div>

      {loading && (
        <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-alt" />)}</div>
      )}

      {showError && (
        <div className="rounded-2xl border border-surface-border bg-surface px-6 py-12 text-center">
          <h2 className="text-lg font-semibold text-ink">Couldn’t load your addresses</h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-soft">Check your connection and try again — your saved addresses are safe.</p>
          <button onClick={() => void load()} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700">
            Retry
          </button>
        </div>
      )}

      {showEmpty && (
        <div className="rounded-2xl border border-surface-border bg-surface px-6 py-12 text-center">
          <Illustration className="mx-auto mb-5" />
          <h2 className="text-lg font-semibold text-ink">No saved addresses</h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-soft">Add your delivery address once and checkout is a tap faster next time.</p>
          <button onClick={startAdd} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700">
            <PlusIcon /> Add new address
          </button>
        </div>
      )}

      {showForm && (
        <form onSubmit={save} className="overflow-hidden rounded-2xl border border-surface-border bg-surface">
          <div className="flex items-center gap-4 border-b border-surface-border bg-surface-alt px-5 py-4">
            {editing === 'new' && <Illustration className="h-12 w-[64px] shrink-0" small />}
            <div>
              <h2 className="text-base font-semibold text-ink">{editing === 'new' ? 'Add new address' : 'Edit address'}</h2>
              <p className="text-[12.5px] text-ink-muted">Start with your pincode — we’ll fill in the city and state.</p>
            </div>
          </div>

          <div className="space-y-4 p-5">
            {/* Pincode first */}
            <Field
              label="Pincode"
              inputRef={pinRef}
              value={form.pincode}
              inputMode="numeric"
              onChange={(v) => { const p = v.replace(/\D/g, '').slice(0, 6); setForm({ ...form, pincode: p }); checkPincode(p); }}
              error={showErrors ? (pin.status === 'bad' ? 'We do not recognise this pincode.' : errors.pincode) : null}
              hint={pin.status === 'checking' ? 'Checking pincode…' : undefined}
            />

            {resolved && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} readOnly={pin.cityLocked} error={showErrors ? errors.city : null} />
                <Field label="State" value={pin.state} onChange={() => {}} readOnly />
              </div>
            )}

            <Field label="Full name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} error={showErrors ? errors.name : null} />
            <Field label="Flat / House / Building no." value={form.address1} onChange={(v) => setForm({ ...form, address1: v })} error={showErrors ? errors.line1 : null} />
            <Field label="Area, street, landmark (optional)" value={form.address2} onChange={(v) => setForm({ ...form, address2: v })} error={showErrors ? errors.line2 : null} />

            <div>
              <span className="mb-1.5 block text-[12px] font-medium text-ink-muted">Save address as</span>
              <div className="flex flex-wrap gap-2">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setForm({ ...form, kind: k })}
                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${form.kind === k ? 'border-brand bg-brand/10 text-brand-700' : 'border-surface-border bg-surface text-ink-soft hover:border-ink'}`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} className="h-4 w-4 accent-brand" />
              Set as my default address
            </label>

            {err && <p className="text-[13px] text-danger">{err}</p>}

            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={busy} className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">{busy ? 'Saving…' : 'Save address'}</button>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-surface-border px-5 py-2.5 text-sm font-semibold text-ink hover:border-ink">Cancel</button>
            </div>
          </div>
        </form>
      )}

      {!loading && !showForm && addresses.length > 0 && (
        <div className="space-y-4">
          {addresses.map((a) => {
            const isDefault = a.id === effDefault;
            return (
              <div key={a.id} className="rounded-2xl border border-surface-border bg-surface p-5">
                <div className="mb-2 flex items-center gap-2">
                  <span className="rounded-full bg-surface-strong px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-soft">{a.kind || 'Address'}</span>
                  {isDefault && <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success">Default</span>}
                </div>
                <div className="text-[13.5px] leading-relaxed text-ink">
                  <div className="font-semibold">{a.name}</div>
                  <div className="text-ink-soft">{a.address1}{a.address2 ? `, ${a.address2}` : ''}</div>
                  <div className="text-ink-soft">{[a.city, a.state].filter(Boolean).join(', ')} — {a.pincode}</div>
                  {a.phone && <div className="text-ink-muted">{a.phone}</div>}
                </div>

                {confirming === a.id ? (
                  <div className="mt-3 flex items-center gap-3 border-t border-surface-border pt-3 text-[13px]">
                    <span className="flex-1 text-ink-soft">Delete this address?</span>
                    <button disabled={busy} onClick={() => mutate(`/api/addresses/${a.id}`, 'DELETE', a.id)} className="font-semibold text-danger hover:underline disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
                    <button onClick={() => setConfirming(null)} className="font-semibold text-ink-soft hover:text-ink">Cancel</button>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-5 border-t border-surface-border pt-3 text-[13px] font-semibold">
                    <button onClick={() => startEdit(a)} className="text-ink-soft hover:text-brand-700">Edit</button>
                    {!isDefault && <button onClick={() => mutate(`/api/addresses/${a.id}/default`, 'POST', a.id)} className="text-ink-soft hover:text-brand-700">Set as default</button>}
                    <button onClick={() => setConfirming(a.id)} className="ml-auto text-ink-muted hover:text-danger">Delete</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

function Illustration({ className = '', small = false }: { className?: string; small?: boolean }) {
  return (
    <Image
      src="/illustrations/address-delivery.webp"
      alt=""
      aria-hidden
      width={small ? 128 : 240}
      height={small ? 70 : 132}
      className={`${small ? '' : 'w-[200px] max-w-full'} object-contain ${className}`}
      priority={false}
    />
  );
}

function PlusIcon() {
  return <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
}

function Field({
  label, value, onChange, inputMode, readOnly, error, hint, inputRef,
}: {
  label: string; value: string; onChange: (v: string) => void;
  inputMode?: 'numeric' | 'text'; readOnly?: boolean; error?: string | null; hint?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-muted">{label}</span>
      <input
        ref={inputRef}
        value={value}
        inputMode={inputMode}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border px-3 py-2.5 text-sm text-ink outline-none transition ${error ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/15' : 'border-surface-border focus:border-ink focus:ring-2 focus:ring-ink/10'} ${readOnly ? 'bg-surface-strong/40 text-ink-soft' : 'bg-surface'}`}
      />
      {error ? <span className="mt-1 block text-[12px] text-danger">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-ink-muted">{hint}</span> : null}
    </label>
  );
}
