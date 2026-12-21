'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { SetMobileTitle } from '@/lib/mobile-header';
import type { Address } from '@/lib/addresses-api';
import { effectiveDefaultId } from '@/lib/address-validation';
import { AddressFormSheet } from '@/components/checkout/AddressFormSheet';

/**
 * Address book (Option A, hardened). The list, the empty/error/guest states and delete/set-default live
 * here; adding and editing open the SHARED two-step AddressFormSheet — the exact same pincode-first
 * experience as checkout (delivery illustration, reveal-on-resolve scroll, read-only Pincode/City/State
 * row, per-field scroll, Save gated on validation), so the account flow and checkout never diverge.
 * Exactly ONE "Default" badge shows (effectiveDefaultId), since the backend does not enforce one.
 */
export default function AddressesPage() {
  const { mode, ready } = useCart();
  const { openLogin } = useAuthModal();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false); // a non-401 failure (5xx / offline) — must NOT read as "no addresses"
  const [guest, setGuest] = useState(false); // set from the authed endpoint's 401, never the stale cart mode
  // null = closed; 'new' = add; an Address = edit that address. The add/edit form is the shared sheet.
  const [editTarget, setEditTarget] = useState<Address | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);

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

  const showEmpty = !loading && !loadError && addresses.length === 0;
  const showError = !loading && loadError && addresses.length === 0; // keep any already-loaded list visible

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-24 pt-4 sm:py-8">
      <SetMobileTitle title="My Addresses" />
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="hidden text-2xl font-black tracking-tight text-ink sm:block">My Addresses</h1>
        {addresses.length > 0 && (
          <button onClick={() => setEditTarget('new')} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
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
          <button onClick={() => setEditTarget('new')} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700">
            <PlusIcon /> Add new address
          </button>
        </div>
      )}

      {!loading && addresses.length > 0 && (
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
                    <button onClick={() => setEditTarget(a)} className="text-ink-soft hover:text-brand-700">Edit</button>
                    {!isDefault && <button onClick={() => mutate(`/api/addresses/${a.id}/default`, 'POST', a.id)} className="text-ink-soft hover:text-brand-700">Set as default</button>}
                    <button onClick={() => setConfirming(a.id)} className="ml-auto text-ink-muted hover:text-danger">Delete</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / edit — the same two-step sheet checkout uses, so the experience never diverges. */}
      <AddressFormSheet
        open={editTarget !== null}
        existing={editTarget && editTarget !== 'new' ? editTarget : undefined}
        onClose={() => setEditTarget(null)}
        onSaved={(next) => { setAddresses(next); setEditTarget(null); }}
      />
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
