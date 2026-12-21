'use client';

/**
 * AddressSheet — the New App address picker (src/features/checkout/AddressScreen) as a web sheet, so
 * choosing a delivery or billing address is a clear, focused list — one address per row, the current
 * one marked — instead of an inline radio list expanding on the checkout page. One implementation
 * serves both modes (New App AKT-BILLPICK): billing leads with a "Same as delivery address" row and
 * hides the delivery address from the list ("same" already covers it).
 *
 * It PRESENTS and ADDS; it does not decide which address wins. Picks route through the host's
 * `onChoose` / `onChooseSame`. Adding a new address happens INLINE: the sheet flips to an embedded
 * <AddressForm> (New-App AddAddress parity) so the customer never leaves checkout; on save the new
 * row is selected automatically and the sheet closes back to checkout. Works the same at phone and
 * desktop widths — one responsive sheet, not two layouts.
 */

import { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import type { Address } from '@/lib/addresses-api';
import { effectiveDefaultId } from '@/lib/address-validation';
import { AddressForm } from './AddressForm';

function RadioDot({ on }: { on: boolean }) {
  return (
    <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-brand' : 'border-surface-strong'}`} aria-hidden="true">
      {on && <span className="h-2 w-2 rounded-full bg-brand" />}
    </span>
  );
}

/** A small glyph per address kind — the New App tags each row (home / shop / office / other). */
function KindIcon({ kind }: { kind: string }) {
  const k = (kind || '').toLowerCase();
  const path =
    k === 'shop' ? 'M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6' :
    k === 'office' ? 'M4 21V3h10v18M14 8h6v13M8 7h2M8 11h2M8 15h2' :
    k === 'other' ? 'M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z' :
    'M3 11l9-8 9 8M5 10v10h14V10'; // home (default)
  return (
    <svg className="h-[14px] w-[14px] shrink-0 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function Line({ a }: { a: Address }) {
  return (
    <span className="min-w-0 flex-1 text-[13px] leading-relaxed">
      <span className="flex items-center gap-1.5 font-semibold text-ink">
        <KindIcon kind={a.kind} />
        {a.name}
      </span>
      <span className="mt-0.5 block text-ink-soft">{a.address1}{a.address2 ? `, ${a.address2}` : ''}, {a.city}, {a.state} — {a.pincode}</span>
      {a.phone ? <span className="mt-0.5 block text-[11.5px] text-ink-muted">{a.phone}</span> : null}
    </span>
  );
}

export function AddressSheet({
  open, onClose, mode, addresses, selectedId, defaultId, deliveryAddressId, sameAsDelivery = false, onChoose, onChooseSame, onAdded,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'delivery' | 'billing';
  addresses: Address[];
  /** delivery: the chosen delivery address id; billing: the chosen billing address id (null = same) */
  selectedId: number | null;
  defaultId: number | null;
  /** billing only: the current delivery address, excluded from the billing list ("same" covers it) */
  deliveryAddressId?: number | null;
  sameAsDelivery?: boolean;
  onChoose: (id: number) => void;
  onChooseSame?: () => void;
  /** a new address was saved — the host replaces its address book with the fresh re-list */
  onAdded: (addresses: Address[]) => void;
}) {
  const billing = mode === 'billing';
  const list = billing ? addresses.filter((a) => a.id !== deliveryAddressId) : addresses;
  const [view, setView] = useState<'list' | 'add'>('list');
  const [addStep, setAddStep] = useState<1 | 2>(1); // 1 = pincode, 2 = details (New-App two-step add)

  // Always reopen on the list — a half-filled add form from a previous open must not linger.
  useEffect(() => { setView('list'); setAddStep(1); }, [open]);

  const pick = (id: number) => { onChoose(id); onClose(); };
  const pickSame = () => { onChooseSame?.(); onClose(); };

  // A saved address returns the whole re-listed book. Select the row that wasn't there before (or the
  // new default / newest, as a fallback), hand the book to the host, and drop back to checkout with it
  // applied — the New App's "add → it's now your address" outcome, without leaving the page.
  function handleSaved(next: Address[]) {
    const prevIds = new Set(addresses.map((a) => a.id));
    const added = next.find((a) => !prevIds.has(a.id));
    const newId = added?.id ?? effectiveDefaultId(next) ?? (next.length ? next[next.length - 1].id : null);
    onAdded(next);
    if (newId != null) onChoose(newId);
    setView('list');
    setAddStep(1);
    onClose();
  }

  const title = view === 'add' ? 'Add a new address' : billing ? 'Select billing address' : 'Select delivery address';

  return (
    // FULL-SCREEN, top-anchored: the picker and the add-address flow are complete pages that fill the viewport
    // from the top down (the keyboard just overlays the bottom) — matching the New App's full-screen
    // AddressScreen / AddAddressScreen. The checkout beneath never shows through, and nothing floats at the
    // bottom with a gap above it. Centred card on >=sm.
    <Sheet open={open} onClose={onClose} anchor="top" fullScreen labelledBy="address-sheet-title">

      <header className="flex items-center gap-2 border-b border-surface-border px-4 py-3.5">
        {view === 'add' && (
          <button type="button" onClick={() => { if (addStep === 2) setAddStep(1); else setView('list'); }} aria-label={addStep === 2 ? 'Back to pincode' : 'Back to address list'} className="-ml-1 rounded p-1 text-ink-muted transition hover:text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        )}
        <h2 id="address-sheet-title" className="flex-1 text-[15px] font-semibold text-ink">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-muted transition hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      {view === 'add' ? (
        <AddressForm step={addStep} onStepChange={setAddStep} onSaved={handleSaved} onCancel={() => setView('list')} />
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-4" role="radiogroup" aria-label={billing ? 'Billing address' : 'Delivery address'}>
            <div className="space-y-2">
              {billing && (
                <button type="button" role="radio" aria-checked={sameAsDelivery} onClick={pickSame}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${sameAsDelivery ? 'border-brand bg-brand-50' : 'border-surface-border hover:border-ink-muted'}`}>
                  <RadioDot on={sameAsDelivery} />
                  <span className="min-w-0 flex-1 text-[13px]">
                    <span className="block font-semibold text-ink">Same as delivery address</span>
                    <span className="block text-ink-muted">Used for your invoice only.</span>
                  </span>
                </button>
              )}

              {list.map((a) => {
                const on = billing ? (!sameAsDelivery && a.id === selectedId) : a.id === selectedId;
                return (
                  <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => pick(a.id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${on ? 'border-brand bg-brand-50' : 'border-surface-border hover:border-ink-muted'}`}>
                    <RadioDot on={on} />
                    <Line a={a} />
                    {a.id === defaultId && <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-[10.5px] font-bold text-success">Default</span>}
                  </button>
                );
              })}

              {list.length === 0 && !billing && (
                <p className="py-6 text-center text-[13px] text-ink-muted">No saved addresses yet. Add one below.</p>
              )}
            </div>
          </div>

          <footer className="border-t border-surface-border p-4">
            <button type="button" onClick={() => { setAddStep(1); setView('add'); }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand/50 py-3 text-[13px] font-semibold text-brand transition hover:bg-brand/[0.04]">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              Add a new address
            </button>
          </footer>
        </>
      )}
    </Sheet>
  );
}
