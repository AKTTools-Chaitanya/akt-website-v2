'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PurchaseTracker } from '@/components/PurchaseTracker';
import type { AnalyticsItem, EcommerceExtras } from '@/lib/gtm';

/**
 * Payment result screens — G2.2. The checkout page decides WHICH screen to show from the
 * backend-authoritative `/api/payment/status`; these are presentational only. Crucially:
 *   - PAID is the ONLY screen that claims success, and it is also the ONLY place PurchaseTracker is
 *     mounted — so GA4 `purchase` can fire only after backend-confirmed PAID (and PurchaseTracker
 *     re-verifies independently before firing, deduped by order id).
 *   - ACTIVE/processing never says "paid"; it offers a safe way to re-check or come back, and never
 *     starts another payment while the attempt is unresolved.
 *   - TERMINATED/EXPIRED shows a neutral terminal state; it never claims payment succeeded.
 */

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export interface PaymentCtx {
  orderId: string;
  amount: number; // display payable (rupees) — NOT a proof of payment
  items: AnalyticsItem[];
  extras: EcommerceExtras;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">{children}</div>;
}

function Actions({ primaryHref, primaryLabel, secondaryHref, secondaryLabel }: { primaryHref: string; primaryLabel: string; secondaryHref: string; secondaryLabel: string }) {
  return (
    <div className="mt-6 flex w-full gap-2">
      <Link href={secondaryHref} className="flex-1 rounded-xl border border-surface-border py-3 text-center text-sm font-semibold text-ink active:border-brand">{secondaryLabel}</Link>
      <Link href={primaryHref} className="flex-1 rounded-xl bg-brand py-3 text-center text-sm font-semibold text-white active:scale-[0.98]">{primaryLabel}</Link>
    </div>
  );
}

/** A busy state shown while the Cashfree modal is open or the backend status is being verified. */
export function PaymentBusyScreen({ label }: { label: string }) {
  return (
    <Shell>
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-brand/[0.08] text-brand">
        <svg className="h-8 w-8 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
      </div>
      <h1 className="text-xl font-semibold text-ink">{label}</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Please don’t close or refresh this page.</p>
    </Shell>
  );
}

/** PAID — the only screen that claims success, and the only one that mounts PurchaseTracker. */
export function PaidScreen({ ctx, confirmedPaid }: { ctx: PaymentCtx; confirmedPaid?: boolean }) {
  const orderHref = `/account/orders/${encodeURIComponent(ctx.orderId)}`;
  return (
    <Shell>
      {/* GA4 purchase — PurchaseTracker re-reads the ownership-gated status and fires only on PAID, deduped.
          confirmedPaid: a wallet-only/already-paid order the backend confirmed at placement (no Cashfree
          order to re-read) — fire on that backend signal; dedup still prevents any double-count. */}
      <PurchaseTracker orderId={ctx.orderId} items={ctx.items} extras={ctx.extras} confirmedPaid={confirmedPaid} />

      {/* New-App parity (StatusScreen success). A GREEN success mark — the New App keeps the brand red
          for the primary action, never for the confirmation itself. */}
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7" /></svg>
      </div>
      <h1 className="text-[26px] font-black leading-tight tracking-tight text-ink">Order placed successfully!</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Thank you for shopping with AKT Tools.</p>

      {/* Order card — order number (tap to copy) + amount paid with a shield, matching the New App. */}
      <div className="mt-6 w-full divide-y divide-surface-border overflow-hidden rounded-2xl border border-surface-border bg-white">
        <OrderNumberRow orderId={ctx.orderId} />
        <div className="flex items-center gap-3 px-4 py-3 text-left">
          <svg className="h-[18px] w-[18px] shrink-0 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V6l7-3Z" /><path d="M9 12l2 2 4-4" /></svg>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-ink-muted">Amount paid</p>
            <p className="mt-0.5 text-[15px] font-black tabular-nums text-ink">{inr(ctx.amount)}</p>
          </div>
        </div>
      </div>

      {/* Actions — View order (primary), then Download invoice + Continue shopping, like the New App.
          Both secondary links point at real paid-order routes; the invoice page itself redirects any
          non-PAID order away, so it is only ever offered where an invoice exists. */}
      <div className="mt-6 flex w-full flex-col items-center">
        <Link href={orderHref} className="w-full rounded-xl bg-brand py-3 text-center text-sm font-semibold text-white active:scale-[0.98]">View order</Link>
        <Link href={`${orderHref}/invoice`} className="mt-3 py-1.5 text-sm font-semibold text-brand active:opacity-70">Download invoice</Link>
        <Link href="/" className="mt-1 py-1.5 text-sm font-semibold text-brand active:opacity-70">Continue shopping</Link>
      </div>
    </Shell>
  );
}

/** Order-number row with copy-to-clipboard (New App CopyRow parity). The number stays selectable text
 *  so it is recoverable even where the Clipboard API is unavailable. */
function OrderNumberRow({ orderId }: { orderId: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(orderId); } catch { /* clipboard blocked — the number is still selectable */ }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button type="button" onClick={copy} aria-label={`Copy order number ${orderId}`} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-alt">
      <svg className="h-[18px] w-[18px] shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 7h8M8 11h8M8 15h5" /><path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-2 2-2-2-2 2-2-2-3 2V4a1 1 0 0 1 1-1Z" /></svg>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-muted">Order number</p>
        <p className="mt-0.5 truncate text-[13px] font-bold text-ink" style={{ userSelect: 'text' }}>{orderId}</p>
      </div>
      {copied ? (
        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success">
          <svg className="h-[15px] w-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-5" /></svg>
          Copied
        </span>
      ) : (
        <svg className="h-[18px] w-[18px] shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
      )}
    </button>
  );
}

/**
 * ACTIVE — payment not yet confirmed. Never says "paid". Offers a re-check (focus/return also
 * re-checks) and a safe way to come back. Does NOT start another payment while unresolved.
 */
export function ProcessingScreen({ ctx, onRecheck, rechecking, onContinue }: { ctx: PaymentCtx; onRecheck: () => void; rechecking: boolean; onContinue?: () => void }) {
  const resumable = !!onContinue; // we hold the session → the order is ACTIVE and can be continued
  return (
    <Shell>
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      </div>
      <h1 className="text-xl font-semibold text-ink">{resumable ? 'Finish your payment' : 'Payment processing'}</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Order <span className="font-semibold text-ink">{ctx.orderId}</span> · {inr(ctx.amount)}</p>
      <div className="mt-6 w-full rounded-2xl border border-surface-border bg-surface-alt p-4 text-left text-[13px] text-ink-soft">
        {resumable ? (
          <>
            <p className="font-medium text-ink">Your order is reserved</p>
            <p className="mt-1">You left before the payment finished. Your basket, coupon and wallet amount are saved. Continue below to complete <span className="font-medium text-ink">this same order</span> — you won’t be charged twice and no new order is created. If you already paid, we’ll confirm it automatically.</p>
          </>
        ) : (
          <>
            <p className="font-medium text-ink">We’re confirming your payment</p>
            <p className="mt-1">This can take a moment if your bank or UPI app is still finishing up. We’ll update your order as soon as the payment is confirmed — you don’t need to pay again. You can safely leave this page and check My account later.</p>
          </>
        )}
      </div>
      {/* AKT-H2UI wallet-safe assurance (New App StatusScreen verbatim): the hold is backend-owned and
          is released only on a confirmed terminal/expiry — never merely because the customer left. */}
      <div className="mt-3 flex w-full items-start gap-2 rounded-xl border border-success/25 bg-success/[0.06] p-3 text-left text-[12.5px] text-ink-soft">
        <svg className="mt-0.5 h-4 w-4 shrink-0 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V6l7-3Z" /><path d="M9 12l2 2 4-4" /></svg>
        <span><span className="font-medium text-ink">Your wallet money is safe.</span> Any wallet amount reserved for this order will be released if the payment doesn’t complete.</span>
      </div>
      {resumable && (
        <button onClick={onContinue} className="mt-5 w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white active:scale-[0.98]">Continue payment {inr(ctx.amount)}</button>
      )}
      <button onClick={onRecheck} disabled={rechecking} className={`${resumable ? 'mt-3 border border-surface-border text-ink active:border-brand' : 'mt-5 bg-brand text-white'} w-full rounded-xl py-3 text-sm font-semibold active:scale-[0.98] disabled:opacity-40`}>
        {rechecking ? 'Checking…' : 'Check payment status'}
      </button>
      <Link href="/account" className="mt-3 text-[13px] font-medium text-ink-muted underline active:text-brand">Go to My account</Link>
    </Shell>
  );
}

/** TERMINATED / EXPIRED — neutral terminal state. Never claims payment succeeded. */
export function TerminalScreen({ ctx, expired }: { ctx: PaymentCtx; expired: boolean }) {
  return (
    <Shell>
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-ink/[0.06] text-ink-muted">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M15 9l-6 6M9 9l6 6" /></svg>
      </div>
      <h1 className="text-xl font-semibold text-ink">{expired ? 'Payment session expired' : 'Order closed'}</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Order <span className="font-semibold text-ink">{ctx.orderId}</span></p>
      <div className="mt-6 w-full rounded-2xl border border-surface-border bg-surface-alt p-4 text-left text-[13px] text-ink-soft">
        <p className="mt-0">{expired
          ? 'This payment session is no longer active. If you were charged, it will be reconciled automatically — no action is needed from you. To order again, add the items to your cart and check out.'
          : 'This order is no longer open for payment. If you were charged, it will be reconciled automatically. To order again, add the items to your cart and check out.'}</p>
      </div>
      <Actions secondaryHref="/account" secondaryLabel="My account" primaryHref="/cart" primaryLabel="Back to cart" />
    </Shell>
  );
}

/**
 * Order created but the backend returned no payment session. SAFE recoverable state — the order
 * identity is preserved and NOT re-placed. The customer can re-check status (a late session/settlement
 * may still resolve) or come back via My orders. We never silently create a second order.
 */
export function SessionMissingScreen({ ctx, onRecheck, rechecking }: { ctx: PaymentCtx; onRecheck: () => void; rechecking: boolean }) {
  return (
    <Shell>
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-signal-soft text-signal">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
      </div>
      <h1 className="text-xl font-semibold text-ink">Order reserved — payment not started</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Order <span className="font-semibold text-ink">{ctx.orderId}</span></p>
      <div className="mt-6 w-full rounded-2xl border border-surface-border bg-surface-alt p-4 text-left text-[13px] text-ink-soft">
        <p className="mt-0">Your order is reserved, but we couldn’t start the online payment just now. <span className="font-medium text-ink">Please don’t place the order again.</span> Check the payment status in a moment, or continue from My account — your order and its total are safe.</p>
      </div>
      <button onClick={onRecheck} disabled={rechecking} className="mt-5 w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-40">
        {rechecking ? 'Checking…' : 'Check payment status'}
      </button>
      <Link href="/account" className="mt-3 text-[13px] font-medium text-ink-muted underline active:text-brand">Go to My account</Link>
    </Shell>
  );
}
