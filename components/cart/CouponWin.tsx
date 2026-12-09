'use client';

/**
 * CouponWin — the moment a coupon lands (New App AKT-CPNWIN, src/features/checkout/CouponWin).
 *
 * Applying a coupon already changed two things — the offers row and the amount due — but applied from
 * the sheet, the sheet sits over the very rows that changed, so the saving is almost invisible. This
 * is the connection: a centred card saying what was saved and the code that did it, dismissed only by
 * "Got it" (the backdrop is deliberately NOT dismissable, so a stray tap can't skip the acknowledgement).
 *
 * The figure is the SERVER's — `amount` is read from the host's confirmed totals (summary.coupon), never
 * from a coupon's advertised discount — and the host only mounts this once that confirmed coupon exists,
 * so there is no frame in which it can celebrate a number the order did not receive.
 */

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll, unlockScroll } from '@/lib/scroll-lock';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export function CouponWin({ code, amount, onDismiss }: { code: string; amount: number; onDismiss: () => void }) {
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    lockScroll(document.body);
    const t = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onDismiss(); } };
    document.addEventListener('keydown', onKey, true);
    return () => { cancelAnimationFrame(t); document.removeEventListener('keydown', onKey, true); unlockScroll(document.body); };
  }, [onDismiss]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/50 p-6" role="presentation">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="coupon-win-amount"
        className="w-full max-w-[320px] animate-[couponWinPop_180ms_ease-out] rounded-2xl bg-surface px-5 pb-4 pt-6 text-center shadow-hover"
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/[0.12]">
          <svg className="h-8 w-8 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 12 12 4H4v8l8 8 8-8z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>
        </div>
        <p id="coupon-win-amount" className="text-xl font-bold text-success">Saved {inr(amount)}</p>
        <p className="mt-0.5 text-[13px] text-ink-soft">on this order</p>
        <div className="mx-auto mt-4 inline-block rounded-md bg-surface-alt px-3 py-1">
          <span className="text-[11px] font-black tracking-[0.1em] text-ink-muted">{code.toUpperCase()} APPLIED</span>
        </div>
        <button
          ref={btnRef}
          onClick={onDismiss}
          className="mt-5 w-full rounded-full border border-brand/40 py-3 text-[14px] font-semibold text-brand"
        >
          Got it
        </button>
      </div>
      <style>{`@keyframes couponWinPop{from{opacity:0;transform:scale(0.88)}to{opacity:1;transform:scale(1)}}`}</style>
    </div>,
    document.body,
  );
}
