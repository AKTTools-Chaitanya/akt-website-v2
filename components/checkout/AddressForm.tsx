'use client';

/**
 * AddressForm — the add-a-new-address form, rendered INLINE inside the checkout AddressSheet so the
 * customer never leaves checkout to add an address. It mirrors the New App's AddressForm (two-step):
 *
 *   STEP 1 (pincode) — "Where should we deliver?" one field, with the action directly under it. The
 *     pincode fills city + state and gates the save (an unrecognised pincode is not deliverable).
 *   STEP 2 (details) — the identity + street lines, the kind chooser and the default toggle, with a
 *     DOCKED "Save address" button pinned at the bottom (New-App StickyCta parity).
 *
 * WHY two steps + a docked save. On a phone the on-screen keyboard overlays the bottom of the sheet
 * (the site uses `interactive-widget=resizes-visual`). A single long form put every field below the
 * one in focus — and the Save button — behind the keyboard, so the first-order address step read as
 * broken. Splitting it keeps each step short, and the docked footer keeps the primary action on the
 * keyboard's edge, always visible. The sheet's keyboard-aware layer rests this footer exactly there.
 *
 * It owns only the form; the host (AddressSheet) owns the step (so the sheet's back button is
 * step-aware) and decides which address is selected. On a successful save it hands the freshly
 * re-listed address book back via `onSaved`. Pure field rules live in lib/address-validation.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Address } from '@/lib/addresses-api';
import { addressErrors, isAddressReady, type AddressFields } from '@/lib/address-validation';

const KINDS = ['Home', 'Shop', 'Office', 'Other'] as const;
type FormState = { pincode: string; city: string; name: string; address1: string; address2: string; kind: string; is_default: boolean };
const EMPTY: FormState = { pincode: '', city: '', name: '', address1: '', address2: '', kind: 'Home', is_default: false };
type Pin = { status: 'idle' | 'checking' | 'ok' | 'bad'; state: string; cityLocked: boolean };

export function AddressForm({
  step, onStepChange, onSaved, onCancel, existing,
}: {
  /** 1 = pincode, 2 = details. Owned by the host so the sheet header's Back is step-aware. */
  step: 1 | 2;
  onStepChange: (s: 1 | 2) => void;
  onSaved: (addresses: Address[]) => void;
  onCancel: () => void;
  /** Edit mode (address book): PATCH instead of POST, fields prefilled, pincode already resolved. The
   *  host opens this straight on step 2 (an existing address needs no "where should we deliver?" step). */
  existing?: Address;
}) {
  const [form, setForm] = useState<FormState>(existing
    ? { pincode: existing.pincode, city: existing.city, name: existing.name, address1: existing.address1, address2: existing.address2 ?? '', kind: existing.kind || 'Home', is_default: existing.is_default }
    : EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<'name' | 'line1' | 'line2' | 'city', boolean>>>({});
  // An existing address was resolved once already; treat its pincode as resolved so the form is saveable
  // immediately (and the city it was saved with stays editable — the lookup is not re-run on mount).
  const [pin, setPin] = useState<Pin>(existing
    ? { status: existing.state ? 'ok' : 'idle', state: existing.state ?? '', cityLocked: false }
    : { status: 'idle', state: '', cityLocked: false });
  const pinRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinFocused = useRef(false);

  // Step 1 keeps the New App's treatment: the delivery illustration stays at full content width and is NOT
  // hidden when the keyboard opens. To keep the field + Continue reachable above the keyboard we do what the
  // app's AddressForm does (revealTail) — scroll the step-1 body to its end when the pincode is focused, so
  // the illustration scrolls up out of the way and the field, Continue and result card sit above the keyboard.
  const revealTail = useCallback(() => {
    const run = () => {
      const el = scrollRef.current;
      // Guard `scrollTo` existence: real browsers always have it, but jsdom (tests) does not, and this
      // runs inside a deferred rAF/timeout that can fire after teardown — an unguarded call throws an
      // uncaught exception there. No behaviour change in a browser.
      if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    };
    // Defer past the layer's height update (the Sheet resizes the panel in a rAF on the SAME resize event),
    // then once more after the keyboard has finished animating — scrolling before either leaves Continue
    // behind the keyboard, because the content still fits the pre-keyboard height.
    requestAnimationFrame(() => requestAnimationFrame(run));
    window.setTimeout(run, 300);
  }, []);
  // The keyboard can finish opening a frame after focus fires, so also reveal on the visual-viewport resize —
  // but only while the pincode is focused on step 1, so we never fight the customer's own scrolling on step 2.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => { if (step === 1 && pinFocused.current) revealTail(); };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, [step, revealTail]);

  // Step 2: when a field is focused, bring it to the middle of the visible scroll area, so moving from one
  // field to the next never leaves the new field under the keyboard (the New App's revealLine1 on focus).
  // Deferred past the keyboard animation the same way revealTail is, so it scrolls against the real height.
  const revealField = useCallback((el: HTMLElement) => {
    // Guarded for the same reason as revealTail: jsdom (tests) lacks scrollIntoView and this runs in a
    // deferred rAF/timeout that can fire after teardown. Real browsers always have it — no behaviour change.
    const run = () => { if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    requestAnimationFrame(() => requestAnimationFrame(run));
    window.setTimeout(run, 300);
  }, []);
  const touch = (k: 'name' | 'line1' | 'line2' | 'city') => () => setTouched((t) => ({ ...t, [k]: true }));

  // Step 1: the moment the pincode resolves, scroll the result card into view — the New App fires revealTail
  // from the card's onLayout, so the customer sees WHICH place the pincode mapped to without scrolling.
  useEffect(() => {
    if (step === 1 && pin.status === 'ok') revealTail();
  }, [step, pin.status, revealTail]);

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
  // Why the disabled Save button is disabled — named, so the customer knows what is still missing instead
  // of pressing a dead button. Mirrors the New App's StickyCta hint ("Add your name and the house / shop…").
  const saveHint = !resolved
    ? 'Enter a deliverable pincode first.'
    : errors.name
      ? 'Add the full name to continue.'
      : errors.line1
        ? 'Add the flat / house / building number.'
        : errors.city
          ? 'Add the city to continue.'
          : errors.line2
            ? 'Fix the area / landmark, or leave it empty.'
            : 'Add your name and the house / shop number.';

  // Step 1 → step 2. Blur the pincode first so the keyboard drops as we advance (New-App Keyboard.dismiss).
  const goToDetails = useCallback(() => {
    if (!resolved) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setErr('');
    onStepChange(2);
  }, [resolved, onStepChange]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    // On the pincode step, Enter / submit just advances (never tries to save a half-filled address).
    if (step === 1) { goToDetails(); return; }
    setErr('');
    if (!canSave) {
      setShowErrors(true);
      if (pin.status === 'bad') setErr('We do not recognise this pincode. Please check and try again.');
      else if (!resolved) setErr('Enter a deliverable pincode first.');
      return;
    }
    setBusy(true);
    const body = { name: form.name, address1: form.address1, address2: form.address2, city: form.city, pincode: form.pincode, is_default: form.is_default, kind: form.kind };
    const url = existing ? `/api/addresses/${existing.id}` : '/api/addresses';
    const method = existing ? 'PATCH' : 'POST';
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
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
    // The form is the panel's flex child. Step 1 is a scroll-only screen (the New App puts Continue directly
    // under the field, not in a bar); step 2 adds a docked footer that the sheet's keyboard-aware layer rests
    // on the keyboard's top edge.
    <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
        {step === 1 ? (
          /* -------------------------------------------------- step 1 — where should we deliver */
          <div className="space-y-4">
            {/* The approved delivery illustration — the New App's exact asset (assets/address-delivery.webp,
                1693x929: home, pin, AKT van, city), the anchor of the pincode screen. Same treatment as the
                app: full content width (cap 460, like the app's Mark), ratio preserved by the width/height,
                never stretched or cropped, and NOT hidden when the keyboard opens (revealTail scrolls it up). */}
            <img
              src="/illustrations/address-delivery.webp"
              alt=""
              width={1693}
              height={929}
              className="mx-auto w-full max-w-[460px]"
            />

            <div className="space-y-1 text-center">
              <h3 className="text-[17px] font-bold text-ink">Where should we deliver?</h3>
              <p className="text-[13px] text-ink-muted">Enter your pincode to continue — we’ll fill in the city and state.</p>
            </div>

            <Field
              label="Enter your pincode"
              required
              placeholder="6-digit pincode"
              name="postal-code"
              autoComplete="postal-code"
              inputRef={pinRef}
              value={form.pincode}
              inputMode="numeric"
              autoFocus
              onFocus={() => { pinFocused.current = true; revealTail(); }}
              onBlur={() => { pinFocused.current = false; }}
              onChange={(v) => { const p = v.replace(/\D/g, '').slice(0, 6); setForm({ ...form, pincode: p }); void checkPincode(p); }}
              error={showErrors ? (pin.status === 'bad' ? 'We do not recognise this pincode.' : errors.pincode) : null}
            />

            {/* Continue sits DIRECTLY under the field (New-App step one), not in a docked bar: the eye goes
                illustration → question → field → Continue without crossing a detached footer. */}
            <button
              key="continue"
              type="button"
              onClick={goToDetails}
              disabled={!resolved || pin.status === 'checking'}
              className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              Continue
            </button>

            {pin.status === 'checking' ? (
              <p className="text-center text-[12px] text-ink-muted">Checking pincode…</p>
            ) : resolved ? (
              <PlaceCard city={form.city} state={pin.state} pincode={form.pincode} />
            ) : pin.status === 'bad' ? (
              <p className="text-center text-[12px] text-danger">We do not recognise this pincode. Please check and try again.</p>
            ) : null}
          </div>
        ) : (
          /* -------------------------------------------------- step 2 — complete the address */
          <div className="space-y-4">
            <PlaceCard city={form.city} state={pin.state} pincode={form.pincode} onEdit={() => onStepChange(1)} />

            <Field label="Full name" required name="name" autoComplete="name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} onFocus={(e) => revealField(e.currentTarget)} onBlur={touch('name')} error={(touched.name || showErrors) ? errors.name : null} />
            <Field label="Flat / House / Building no." required name="address-line1" autoComplete="address-line1" value={form.address1} onChange={(v) => setForm({ ...form, address1: v })} onFocus={(e) => revealField(e.currentTarget)} onBlur={touch('line1')} error={(touched.line1 || showErrors) ? errors.line1 : null} />
            <Field label="Area, street, landmark (optional)" name="address-line2" autoComplete="address-line2" value={form.address2} onChange={(v) => setForm({ ...form, address2: v })} onFocus={(e) => revealField(e.currentTarget)} onBlur={touch('line2')} error={(touched.line2 || showErrors) ? errors.line2 : null} />

            {/* Pincode, city and state are one answer from one pincode lookup, so they sit together and are
                read-only — changing the pincode means going Back to step one, which re-resolves all three.
                City stays editable only when the lookup could not supply one (older / unknown pincodes). */}
            <div className="grid grid-cols-[0.8fr_1.25fr_1.1fr] gap-2">
              <LockedField label="Pincode" value={form.pincode} />
              {pin.cityLocked ? (
                <LockedField label="City" value={form.city} />
              ) : (
                <Field label="City" required name="address-level2" autoComplete="address-level2" value={form.city} onChange={(v) => setForm({ ...form, city: v })} onFocus={(e) => revealField(e.currentTarget)} onBlur={touch('city')} error={(touched.city || showErrors) ? errors.city : null} />
              )}
              <LockedField label="State" value={pin.state} />
            </div>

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
          </div>
        )}
      </div>

      {/* Docked footer — STEP 2 ONLY, like the New App (step one's Continue is inline under the field).
          Pinned above the keyboard (the sheet maps the panel onto the area above it). The error sits INSIDE
          the bar, not in the scrolling content, so a save failure is never below the fold where the customer
          would see nothing and press Save again (New-App StickyCta rule). */}
      {step === 2 && (
        <footer className="shrink-0 border-t border-surface-border p-4">
          {err ? (
            <p className="mb-2 text-[13px] text-danger">{err}</p>
          ) : !canSave ? (
            <p className="mb-2 text-[12px] text-ink-muted">{saveHint}</p>
          ) : null}
          <button
            type="submit"
            disabled={busy || !canSave}
            className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save address'}
          </button>
        </footer>
      )}
    </form>
  );
}

/** The pincode lookup result — city + state, with an optional "Edit" that returns to the pincode step. */
function PlaceCard({ city, state, pincode, onEdit }: { city: string; state: string; pincode: string; onEdit?: () => void }) {
  const place = [city, state].filter(Boolean).join(', ');
  return (
    <div className="flex items-center gap-3 rounded-xl border border-success/30 bg-success/5 p-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success" aria-hidden>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-ink">{place || `Pincode ${pincode}`}</p>
        <p className="text-[11.5px] text-ink-muted">Pincode {pincode}</p>
      </div>
      {onEdit && (
        <button type="button" onClick={onEdit} className="shrink-0 text-[13px] font-semibold text-brand hover:text-brand-700">Edit</button>
      )}
    </div>
  );
}

/** A resolved, read-only location value (pincode / city / state): visibly non-editable, with a confirm
 *  tick. The three sit in one row — one lookup supplied them all, so they are changed together via Back. */
function LockedField({ label, value }: { label: string; value: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-muted">{label}</span>
      <div className="relative">
        <input
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          value={value}
          className="w-full rounded-lg border border-surface-border bg-surface-strong/40 px-3 py-2.5 pr-8 text-sm text-ink-soft outline-none"
        />
        {value ? (
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-success" aria-hidden>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></svg>
          </span>
        ) : null}
      </div>
    </label>
  );
}

function Field({
  label, value, onChange, inputMode, readOnly, error, hint, inputRef, name, autoComplete, autoFocus,
  placeholder, required, onFocus, onBlur,
}: {
  label: string; value: string; onChange: (v: string) => void;
  inputMode?: 'numeric' | 'text'; readOnly?: boolean; error?: string | null; hint?: string;
  inputRef?: React.RefObject<HTMLInputElement>; name?: string; autoComplete?: string; autoFocus?: boolean;
  placeholder?: string; required?: boolean; onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void; onBlur?: () => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-muted">
        {label}{required && <span className="text-brand"> *</span>}
      </span>
      <input
        ref={inputRef}
        id={name}
        name={name}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        inputMode={inputMode}
        readOnly={readOnly}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border px-3 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-muted ${error ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/15' : 'border-surface-border focus:border-ink focus:ring-2 focus:ring-ink/10'} ${readOnly ? 'bg-surface-strong/40 text-ink-soft' : 'bg-surface'}`}
      />
      {error ? <span className="mt-1 block text-[12px] text-danger">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-ink-muted">{hint}</span> : null}
    </label>
  );
}
