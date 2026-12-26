'use client';

/**
 * WalletRechargeSuccess — the confirmation the owner asked for (ab08 §4): a popup like the Order-Placed
 * screen, shown the moment a top-up is CONFIRMED SETTLED by the backend.
 *
 * It reuses the Order-Placed visual language (PaymentResult.PaidScreen): a GREEN success mark in a
 * `bg-success-soft` circle, a bold `font-black` headline, the amount, and a single primary action — and
 * the celebratory-modal shell of CouponWin (portal + scroll-lock + Esc/focus + pop animation).
 *
 * MONEY-SAFETY: this is presentational only and NEVER decides success. The host (WalletScreen) mounts it
 * ONLY after `/api/wallet/topup/status` returns PAID (the sole authority) — never on an SDK/redirect
 * "success" alone. `amount` and `balancePaise` are the figures the host already holds from the verified
 * top-up and the refreshed server balance; nothing is summed or decided here.
 */

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll, unlockScroll } from '@/lib/scroll-lock';
import { formatINR } from '@/lib/price';

const rupees = (paise: number) => formatINR(Math.round(paise) / 100);

export function WalletRechargeSuccess({
  amount,
  balancePaise,
  onDismiss,
}: {
  amount: number; // rupees added (verified top-up amount); 0 when unknown (recovered flow)
  balancePaise: number | null; // refreshed available balance, or null if not yet known
  onDismiss: () => void;
}) {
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
        aria-labelledby="wallet-recharge-title"
        className="w-full max-w-[340px] animate-[walletRechargePop_180ms_ease-out] rounded-2xl bg-surface px-5 pb-5 pt-7 text-center shadow-hover"
        data-testid="wallet-recharge-success"
      >
        {/* Order-Placed parity: a GREEN success check in a soft-success circle. */}
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success">
          <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l4 4L19 7" /></svg>
        </div>

        <h1 id="wallet-recharge-title" className="text-[22px] font-black leading-tight tracking-tight text-ink">
          Wallet Recharge Successful!
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted" data-testid="wallet-recharge-message">
          {amount > 0 ? <><span className="font-semibold text-ink">{formatINR(amount)}</span> has been added to your wallet.</> : 'Your wallet has been topped up.'}
        </p>

        {typeof balancePaise === 'number' && (
          <div className="mt-5 rounded-2xl border border-surface-border bg-surface-alt px-4 py-3 text-left">
            <p className="text-xs text-ink-muted">Available balance</p>
            <p className="mt-0.5 text-[17px] font-black tabular-nums text-ink" data-testid="wallet-recharge-balance">{rupees(balancePaise)}</p>
          </div>
        )}

        <button
          ref={btnRef}
          onClick={onDismiss}
          className="mt-6 w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white transition active:scale-[0.98] hover:bg-brand-700"
        >
          OK
        </button>
      </div>
      <style>{`@keyframes walletRechargePop{from{opacity:0;transform:scale(0.88)}to{opacity:1;transform:scale(1)}}`}</style>
    </div>,
    document.body,
  );
}
