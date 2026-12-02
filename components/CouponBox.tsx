'use client';

import { useEffect, useState } from 'react';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import type { EligibleCoupon } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Coupon experience — proactive. Surfaces the best applicable coupon as a one-tap suggestion
 * (drives conversion + AOV), with a manual-entry fallback. Applied state leads with savings.
 */
export function CouponBox() {
  const { mode, summary, applyCoupon, removeCoupon } = useCart();
  const { openLogin } = useAuthModal();
  const [eligible, setEligible] = useState<EligibleCoupon[]>([]);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const applied = summary?.coupon?.code;
  const savedPaise = summary?.coupon?.discount_paise ?? 0;

  useEffect(() => {
    if (mode !== 'server' || applied) return;
    fetch('/api/coupons').then((r) => (r.ok ? r.json() : null)).then((j) => j?.ok && setEligible(j.data?.coupons ?? []));
  }, [mode, applied]);

  if (mode !== 'server') {
    return (
      <button onClick={openLogin} className="flex w-full items-center gap-2.5 rounded-2xl border border-dashed border-surface-border px-4 py-3.5 text-left text-[13px] text-ink-muted active:border-brand">
        <Tag /> Sign in to apply a coupon
      </button>
    );
  }

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand/25 bg-brand/[0.05] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white"><Check /></span>
          <div className="text-[13px]">
            <span className="font-semibold text-ink">{applied}</span> applied
            {savedPaise > 0 && <div className="text-[12px] font-medium text-brand">You saved {inr(savedPaise / 100)}</div>}
          </div>
        </div>
        <button onClick={removeCoupon} className="text-[12px] font-medium text-ink-muted underline active:text-brand">Remove</button>
      </div>
    );
  }

  async function apply(c: string) {
    setErr(''); setBusy(true);
    const r = await applyCoupon(c);
    setBusy(false);
    if (!r.ok) setErr(r.message || 'Could not apply this coupon.');
    else { setCode(''); setOpen(false); }
  }

  const best = eligible[0];
  const benefit = (c: EligibleCoupon) => (c.type === 'fixed' ? `Save ${inr(c.value)}` : `${c.value}% off${c.max ? ` up to ${inr(c.max)}` : ''}`);

  return (
    <div className="overflow-hidden rounded-2xl border border-surface-border bg-surface">
      {best && (
        <button onClick={() => apply(best.code)} disabled={busy} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-brand/[0.03] disabled:opacity-60">
          <span className="flex items-center gap-2.5">
            <span className="text-brand"><Tag /></span>
            <span className="text-[13px]">
              Apply <span className="font-semibold text-ink">{best.code}</span>
              <span className="ml-1.5 text-ink-muted">· {benefit(best)}</span>
            </span>
          </span>
          <span className="text-[12px] font-semibold text-brand">{busy ? '…' : 'APPLY'}</span>
        </button>
      )}

      <div className={best ? 'border-t border-surface-border' : ''}>
        {!open ? (
          <button onClick={() => setOpen(true)} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[13px] text-ink-soft active:text-brand">
            {!best && <span className="text-ink-muted"><Tag /></span>}
            Have another coupon?
          </button>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) apply(code.trim()); }} className="p-3">
            <div className="flex gap-2">
              <input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Enter code" className="min-w-0 flex-1 rounded-xl border border-surface-border bg-transparent px-3 py-2.5 text-sm uppercase outline-none focus:border-brand" />
              <button type="submit" disabled={busy || !code.trim()} className="rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-40">{busy ? '…' : 'Apply'}</button>
            </div>
            {err && <p className="mt-2 text-[12px] text-danger">{err}</p>}
          </form>
        )}
      </div>
      {err && !open && <p className="px-4 pb-3 text-[12px] text-danger">{err}</p>}
    </div>
  );
}

function Tag() { return (<svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20.6 13.4 12 22l-9-9V4h9l8.6 8.6a1 1 0 0 1 0 1.4Z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>); }
function Check() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7" /></svg>); }
