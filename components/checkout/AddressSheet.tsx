'use client';

/**
 * AddressSheet — the New App address picker (src/features/checkout/AddressScreen, opened from
 * checkout's "Change") as a web sheet, so choosing a delivery or billing address is a clear, focused
 * list — one address per row, the current one marked — instead of an inline radio list expanding on
 * the checkout page (which pushed everything else down and read ambiguously when two saved addresses
 * looked alike).
 *
 * It PRESENTS; it does not decide. Every pick routes through the host's `onChoose` / `onChooseSame`,
 * which set the delivery/billing address exactly as the old inline controls did. Adding a new address
 * reuses the existing account page (the same link the inline list used). Billing mode leads with a
 * "Same as delivery address" row and lists the other saved addresses (the delivery one is already
 * covered by "same"), matching the New App's billing variant.
 */

import Link from 'next/link';
import { Sheet } from '@/components/ui/Sheet';
import type { Address } from '@/lib/addresses-api';

function RadioDot({ on }: { on: boolean }) {
  return (
    <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-brand' : 'border-surface-strong'}`} aria-hidden="true">
      {on && <span className="h-2 w-2 rounded-full bg-brand" />}
    </span>
  );
}

function Line({ a }: { a: Address }) {
  return (
    <span className="min-w-0 flex-1 text-[13px] leading-relaxed">
      <span className="block font-semibold text-ink">{a.name}</span>
      <span className="block text-ink-soft">{a.address1}{a.address2 ? `, ${a.address2}` : ''}, {a.city}, {a.state} — {a.pincode}</span>
      {a.phone ? <span className="mt-0.5 block text-[11.5px] text-ink-muted">{a.phone}</span> : null}
    </span>
  );
}

export function AddressSheet({
  open, onClose, mode, addresses, selectedId, defaultId, deliveryAddressId, sameAsDelivery = false, onChoose, onChooseSame,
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
}) {
  const billing = mode === 'billing';
  const list = billing ? addresses.filter((a) => a.id !== deliveryAddressId) : addresses;
  const pick = (id: number) => { onChoose(id); onClose(); };
  const pickSame = () => { onChooseSame?.(); onClose(); };

  return (
    <Sheet open={open} onClose={onClose} labelledBy="address-sheet-title" panelClassName="flex max-h-[88dvh] flex-col">
      <header className="flex items-center gap-2 border-b border-surface-border px-4 py-3.5">
        <h2 id="address-sheet-title" className="flex-1 text-[15px] font-semibold text-ink">
          {billing ? 'Select billing address' : 'Select delivery address'}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-muted transition hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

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
            <p className="py-6 text-center text-[13px] text-ink-muted">No saved addresses yet.</p>
          )}
        </div>
      </div>

      <footer className="border-t border-surface-border p-4">
        <Link href="/account/addresses" className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-brand/50 py-3 text-[13px] font-semibold text-brand transition hover:bg-brand/[0.04]">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          Add a new address
        </Link>
      </footer>
    </Sheet>
  );
}
