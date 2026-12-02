'use client';

import { useCallback, useEffect, useState } from 'react';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import type { Address } from '@/lib/addresses-api';

type FormState = { name: string; address1: string; address2: string; city: string; pincode: string; is_default: boolean };
const EMPTY: FormState = { name: '', address1: '', address2: '', city: '', pincode: '', is_default: false };

/** Address book — add / edit / delete / set-default. Server-scoped to the signed-in user. */
export default function AddressesPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // New-App parity: the pincode resolves to a state/city (locked), and an unrecognised one blocks save.
  const [pin, setPin] = useState<{ status: 'idle' | 'checking' | 'ok' | 'bad'; state: string; cityLocked: boolean }>({ status: 'idle', state: '', cityLocked: false });

  // Resolve a 6-digit pincode to state/city via the shared api-show-states (through the BFF).
  const checkPincode = useCallback(async (pincode: string, prefillCity: string) => {
    if (!/^\d{6}$/.test(pincode)) { setPin({ status: 'idle', state: '', cityLocked: false }); return; }
    setPin((p) => ({ ...p, status: 'checking' }));
    try {
      const r = await fetch('/api/addresses/resolve-pincode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pincode }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) { setPin({ status: 'bad', state: '', cityLocked: false }); return; }
      if (!j.recognised) { setPin({ status: 'bad', state: '', cityLocked: false }); return; }
      const cityLocked = Boolean(j.city);
      if (cityLocked) setForm((f) => ({ ...f, city: j.city }));
      else if (prefillCity) setForm((f) => ({ ...f, city: prefillCity }));
      setPin({ status: 'ok', state: j.state ?? '', cityLocked });
    } catch {
      setPin({ status: 'bad', state: '', cityLocked: false });
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch('/api/addresses');
    if (r.ok) {
      const j = await r.json();
      setAddresses(j.data?.addresses ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (ready && mode === 'server') load();
    else if (ready) setLoading(false);
  }, [ready, mode, load]);

  if (ready && mode !== 'server') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-ink">Your addresses</h1>
        <p className="mt-2 text-sm text-ink-muted">Sign in to manage your delivery addresses.</p>
        <button onClick={openLogin} className="mt-6 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700">Sign in</button>
      </div>
    );
  }

  function startAdd() { setForm(EMPTY); setErr(''); setPin({ status: 'idle', state: '', cityLocked: false }); setEditing('new'); }
  function startEdit(a: Address) {
    setForm({ name: a.name, address1: a.address1, address2: a.address2 ?? '', city: a.city, pincode: a.pincode, is_default: a.is_default });
    setErr('');
    // Pre-resolved: an existing address already has a server-derived state.
    setPin({ status: a.state ? 'ok' : 'idle', state: a.state ?? '', cityLocked: false });
    setEditing(a.id);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (pin.status === 'bad') { setErr('We do not recognise this pincode. Please check and try again.'); return; }
    if (pin.status === 'checking') { setErr('Checking the pincode — one moment…'); return; }
    setBusy(true);
    const url = editing === 'new' ? '/api/addresses' : `/api/addresses/${editing}`;
    const method = editing === 'new' ? 'POST' : 'PATCH';
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok || !j.ok) { setErr(j.message || 'Could not save the address.'); return; }
    setAddresses(j.data?.addresses ?? []);
    setEditing(null);
  }

  async function mutate(url: string, method: string) {
    setBusy(true);
    const r = await fetch(url, { method });
    const j = await r.json();
    setBusy(false);
    if (r.ok && j.ok) setAddresses(j.data?.addresses ?? []);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-ink">Your addresses</h1>
        {editing === null && (
          <button onClick={startAdd} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Add address</button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <div className="space-y-4">
          {editing !== null && (
            <form onSubmit={save} className="space-y-3 rounded-xl border border-surface-border bg-surface-alt p-5">
              <h2 className="text-sm font-semibold text-ink">{editing === 'new' ? 'New address' : 'Edit address'}</h2>
              <Field label="Full name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <Field label="Address" value={form.address1} onChange={(v) => setForm({ ...form, address1: v })} />
              <Field label="Apartment, landmark (optional)" value={form.address2} onChange={(v) => setForm({ ...form, address2: v })} />
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Pincode"
                  value={form.pincode}
                  onChange={(v) => { const p = v.replace(/\D/g, '').slice(0, 6); setForm({ ...form, pincode: p }); checkPincode(p, form.city); }}
                  inputMode="numeric"
                />
                <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} readOnly={pin.cityLocked} />
              </div>
              {pin.status === 'checking' && <p className="text-[12px] text-ink-muted">Checking pincode…</p>}
              {pin.status === 'ok' && pin.state && <p className="text-[12px] text-ink-muted">State: <span className="font-medium text-ink">{pin.state}</span></p>}
              {pin.status === 'bad' && <p className="text-[12px] text-danger">We do not recognise this pincode. Please check and try again.</p>}
              <label className="flex items-center gap-2 text-[13px] text-ink">
                <input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
                Set as default address
              </label>
              {err && <p className="text-[13px] text-danger">{err}</p>}
              <div className="flex gap-2 pt-1">
                <button type="submit" disabled={busy} className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">{busy ? 'Saving…' : 'Save'}</button>
                <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-ink/20 px-5 py-2.5 text-sm font-semibold text-ink hover:border-ink">Cancel</button>
              </div>
            </form>
          )}

          {addresses.length === 0 && editing === null && (
            <p className="text-sm text-ink-muted">No saved addresses yet.</p>
          )}

          {addresses.map((a) => (
            <div key={a.id} className="rounded-xl border border-surface-border p-4">
              <div className="flex items-start justify-between">
                <div className="text-[13px] leading-relaxed text-ink">
                  <div className="font-semibold">
                    {a.name}
                    {a.is_default && <span className="ml-2 rounded bg-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-brand">Default</span>}
                  </div>
                  <div className="text-ink-soft">{a.address1}{a.address2 ? `, ${a.address2}` : ''}</div>
                  <div className="text-ink-soft">{a.city}, {a.state} — {a.pincode}</div>
                  {a.phone && <div className="text-ink-muted">{a.phone}</div>}
                </div>
              </div>
              <div className="mt-3 flex gap-4 text-[12px]">
                <button onClick={() => startEdit(a)} className="text-ink-muted underline hover:text-brand">Edit</button>
                {!a.is_default && <button onClick={() => mutate(`/api/addresses/${a.id}/default`, 'POST')} className="text-ink-muted underline hover:text-brand">Set default</button>}
                <button onClick={() => mutate(`/api/addresses/${a.id}`, 'DELETE')} className="text-ink-muted underline hover:text-danger">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, inputMode, readOnly }: { label: string; value: string; onChange: (v: string) => void; inputMode?: 'numeric' | 'text'; readOnly?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-muted">{label}</span>
      <input
        value={value}
        inputMode={inputMode}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border border-surface-border px-3 py-2.5 text-sm text-ink outline-none focus:border-brand ${readOnly ? 'bg-surface-strong/40 text-ink-soft' : 'bg-surface'}`}
      />
    </label>
  );
}
