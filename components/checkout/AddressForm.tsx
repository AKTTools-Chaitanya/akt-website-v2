'use client';

/**
 * AddressForm — the add-a-new-address form, rendered INLINE inside the checkout AddressSheet so the
 * customer never leaves checkout to add an address (the old flow navigated to /account/addresses and
 * re-mounted checkout on return). It mirrors the New App's AddAddressScreen / AddressForm: pincode
 * FIRST (it fills city + state and gates the save — an unrecognised pincode is not deliverable), then
 * the identity and street lines, a kind chooser, and an optional "default" toggle.
 *
 * It owns only the form; it never decides which address is selected. On a successful save it hands the
 * freshly re-listed address book back to the host via `onSaved`, which selects the new row and closes.
 * Pure field rules live in lib/address-validation (shared with the account book and its tests), so the
 * form here and the form there agree character-for-character.
 */

import { useCallback, useRef, useState } from 'react';
import type { Address } from '@/lib/addresses-api';
import { addressErrors, isAddressReady, type AddressFields } from '@/lib/address-validation';

const KINDS = ['Home', 'Shop', 'Office', 'Other'] as const;
type FormState = { pincode: string; city: string; name: string; address1: string; address2: string; kind: string; is_default: boolean };
const EMPTY: FormState = { pincode: '', city: '', name: '', address1: '', address2: '', kind: 'Home', is_default: false };
type Pin = { status: 'idle' | 'checking' | 'ok' | 'bad'; state: string; cityLocked: boolean };

export function AddressForm({ onSaved, onCancel }: { onSaved: (addresses: Address[]) => void; onCancel: () => void }) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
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
    const body = { name: form.name, address1: form.address1, address2: form.address2, city: form.city, pincode: form.pincode, is_default: form.is_default, kind: form.kind };
    try {
      const r = await fetch('/api/addresses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      setBusy(false);
      if (!r.ok || !j.ok) { setErr(j.message || 'Could not save the address.'); return; }
      onSaved(j.data?.addresses ?? []);
    } catch {
      setBusy(false);
      setErr('Could not save the address. Please try again.');
    }
  }

  return (
    <form onSubmit={save} className="space-y-4 p-4">
      <p className="text-[12.5px] text-ink-muted">Start with your pincode — we’ll fill in the city and state.</p>

      <Field
        label="Pincode"
        name="postal-code"
        autoComplete="postal-code"
        inputRef={pinRef}
        value={form.pincode}
        inputMode="numeric"
        onChange={(v) => { const p = v.replace(/\D/g, '').slice(0, 6); setForm({ ...form, pincode: p }); void checkPincode(p); }}
        error={showErrors ? (pin.status === 'bad' ? 'We do not recognise this pincode.' : errors.pincode) : null}
        hint={pin.status === 'checking' ? 'Checking pincode…' : undefined}
      />

      {resolved && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="City" name="address-level2" autoComplete="address-level2" value={form.city} onChange={(v) => setForm({ ...form, city: v })} readOnly={pin.cityLocked} error={showErrors ? errors.city : null} />
          <Field label="State" name="address-level1" autoComplete="address-level1" value={pin.state} onChange={() => {}} readOnly />
        </div>
      )}

      <Field label="Full name" name="name" autoComplete="name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} error={showErrors ? errors.name : null} />
      <Field label="Flat / House / Building no." name="address-line1" autoComplete="address-line1" value={form.address1} onChange={(v) => setForm({ ...form, address1: v })} error={showErrors ? errors.line1 : null} />
      <Field label="Area, street, landmark (optional)" name="address-line2" autoComplete="address-line2" value={form.address2} onChange={(v) => setForm({ ...form, address2: v })} error={showErrors ? errors.line2 : null} />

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
        <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">{busy ? 'Saving…' : 'Save address'}</button>
        <button type="button" onClick={onCancel} className="rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink">Cancel</button>
      </div>
    </form>
  );
}

function Field({
  label, value, onChange, inputMode, readOnly, error, hint, inputRef, name, autoComplete,
}: {
  label: string; value: string; onChange: (v: string) => void;
  inputMode?: 'numeric' | 'text'; readOnly?: boolean; error?: string | null; hint?: string;
  inputRef?: React.RefObject<HTMLInputElement>; name?: string; autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-muted">{label}</span>
      <input
        ref={inputRef}
        id={name}
        name={name}
        autoComplete={autoComplete}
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
