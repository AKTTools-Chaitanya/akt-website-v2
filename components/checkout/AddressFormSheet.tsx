'use client';

/**
 * AddressFormSheet — the refined two-step add/edit address form (AddressForm) inside the shared
 * full-screen Sheet, with its own header. The address book (/account/addresses) opens this to add or
 * edit an address, so the account flow gets the EXACT same experience as checkout's AddressSheet: the
 * pincode-first step with the delivery illustration, the reveal-on-resolve scroll, the read-only
 * Pincode/City/State row, the per-field scroll, and the Save button gated on validation.
 *
 * Checkout's AddressSheet embeds AddressForm itself (it also owns the address *list*); the account page
 * owns its own list, so it needs only this slim add/edit wrapper. Both mount AddressForm in the same
 * `Sheet fullScreen anchor="top"`, so the keyboard-aware behaviour is identical in both places.
 */

import { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import type { Address } from '@/lib/addresses-api';
import { AddressForm } from './AddressForm';

export function AddressFormSheet({
  open, existing, onClose, onSaved,
}: {
  open: boolean;
  /** present = edit an existing address (PATCH, opens on step 2); absent = add a new one (step 1). */
  existing?: Address;
  onClose: () => void;
  /** the save returned the whole re-listed book — the page replaces its list and closes the sheet. */
  onSaved: (addresses: Address[]) => void;
}) {
  const [step, setStep] = useState<1 | 2>(existing ? 2 : 1);

  // Each (re)open starts at the right step: step 2 for an edit (pincode already resolved), step 1 for a
  // new address. Resetting on open also drops any half-finished step from a previous open.
  useEffect(() => { if (open) setStep(existing ? 2 : 1); }, [open, existing]);

  // Back is step-aware. Adding: step 2 → step 1, step 1 → close. Editing: the pincode step is optional
  // (reached only via the card's Edit), so step 1 → back to the details, and the details → close.
  const back = () => {
    if (existing) { if (step === 1) setStep(2); else onClose(); }
    else { if (step === 2) setStep(1); else onClose(); }
  };

  const title = existing ? 'Edit address' : 'Add a new address';

  return (
    <Sheet open={open} onClose={onClose} anchor="top" fullScreen labelledBy="address-form-sheet-title">
      <header className="flex items-center gap-2 border-b border-surface-border px-4 py-3.5">
        <button type="button" onClick={back} aria-label="Back" className="-ml-1 rounded p-1 text-ink-muted transition hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <h2 id="address-form-sheet-title" className="flex-1 text-[15px] font-semibold text-ink">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-muted transition hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <AddressForm step={step} onStepChange={setStep} existing={existing} onSaved={onSaved} onCancel={onClose} />
    </Sheet>
  );
}
