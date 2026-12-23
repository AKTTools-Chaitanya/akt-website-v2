'use client';

import Image from 'next/image';
import Link from 'next/link';
import { mediaUrl } from '@/lib/media';

/**
 * ResumePanel — AKT-ORDERRESUME (New-App parity: the "Continue payment" screen).
 *
 * Shown when the customer returns to Checkout with an OUTSTANDING order (typically after a Cashfree /
 * UPI redirect remounted the page). It presents the order EXACTLY as it was placed — the frozen line
 * items, the frozen money, the wallet already held — sourced from /api/checkout/resume (api-view-order),
 * NOT from the live cart. This is the whole point of the resume lifecycle: the placed order is
 * authoritative; a drifted live cart can never silently change the basket, total or wallet on return.
 *
 * It offers two actions, mirroring the New App:
 *   - Continue payment → re-open the order's ORIGINAL Cashfree session (no new order, no second hold).
 *     Enabled only when the order is genuinely resumable (unpaid, in-stock, unexpired, has a session).
 *   - Change items → go to the cart. Deliberately editing the basket there starts a NEW order on the
 *     next checkout (the backend mints a fresh ref), so a genuinely changed basket never overwrites the
 *     outstanding one. The old order stays safe and resumable until it is paid, reconciled or expires.
 *
 * When the order is NOT resumable the secondary CTA reads "Start a new order" and fires `onStartNewOrder`
 * (AKT-PAIDFRESH) instead of `onChangeItems`: a SETTLED order is never flagged terminal, so its identity
 * must be released explicitly here or the next checkout re-shows this same "already paid" panel for the
 * whole 2h cookie TTL. `onStartNewOrder` releases a confirmed-paid identity server-side, then → /cart.
 */

export interface ResumeItem {
  pid: number;
  name: string;
  image: string;
  qty: number;
  unit_paise: number;
  line_total_paise: number;
}
export interface ResumeView {
  order_id: string;
  status_label: string;
  payment_status_label: string;
  items: ResumeItem[];
  totals: { subtotal_paise: number; discount_paise: number; shipping_paise: number; tax_paise: number; grand_paise: number };
  wallet: { applied_paise: number; online_paise: number };
  unavailable_pids: number[];
  resume:
    | { ok: true; session_id: string }
    | { ok: false; reason: 'settled' | 'blocked' | 'expired' | 'no-session' | 'unreadable'; message?: string };
}

const inr = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function Row({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className={`text-[13px] ${strong ? 'font-semibold text-ink' : 'text-ink-muted'}`}>{label}</span>
      <span className={`tabular-nums ${strong ? 'text-base font-bold text-ink' : accent ? 'font-semibold text-success' : 'text-[13px] font-semibold text-ink'}`}>{value}</span>
    </div>
  );
}

export function ResumePanel({
  view,
  onContinue,
  onChangeItems,
  onStartNewOrder,
  busy,
}: {
  view: ResumeView;
  onContinue: () => void;
  onChangeItems: () => void;
  onStartNewOrder: () => void;
  busy: boolean;
}) {
  const resumable = view.resume.ok;
  const walletApplied = view.wallet.applied_paise;
  const online = view.wallet.online_paise;

  // A specific, actionable line when the order cannot be resumed — never a silent fallback.
  const blockMessage =
    view.resume.ok
      ? null
      : view.resume.reason === 'settled'
        ? 'This order is already paid — check My Orders for its status.'
        : view.resume.reason === 'blocked'
          ? view.resume.message || 'Some items in this order are no longer in stock.'
          : view.resume.reason === 'expired'
            ? 'This payment session has expired.'
            : 'This order can’t be resumed here.';

  return (
    <div className="mx-auto max-w-xl px-4 py-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-ink">{resumable ? 'Complete your payment' : 'Your pending order'}</h1>
        <Link href="/cart" className="text-[13px] font-semibold text-ink-muted hover:text-ink">Back to cart</Link>
      </div>
      <p className="mb-4 text-[13px] text-ink-muted">
        {resumable
          ? 'This is the order you already placed. Continue to finish paying for it — the items, total and wallet are exactly as you left them.'
          : 'This is the order you already placed. It can’t be continued right now — start a new order to buy afresh.'}
      </p>

      {/* The FROZEN basket — from the order, never the live cart. */}
      <div className="rounded-2xl border border-surface-border bg-surface">
        <div className="border-b border-surface-border px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
          Order #{view.order_id} · {view.items.length} item{view.items.length === 1 ? '' : 's'}
        </div>
        <ul className="divide-y divide-surface-border">
          {view.items.map((it) => {
            const short = view.unavailable_pids.includes(it.pid);
            // mediaUrl(path, file): the image is the SECOND arg. pro_image is already absolute, so the
            // path is null. An empty result (no image on the frozen line) renders a plain tinted tile.
            const src = mediaUrl(null, it.image);
            return (
              <li key={it.pid} className="flex items-center gap-3 px-4 py-3">
                <span className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-surface-strong">
                  {src ? <Image src={src} alt="" fill sizes="48px" className="object-cover" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{it.name}</span>
                  <span className="block text-[12px] text-ink-muted">
                    Qty {it.qty} · {inr(it.unit_paise)}
                    {short ? <span className="ml-1 font-semibold text-signal">· out of stock</span> : null}
                  </span>
                </span>
                <span className="tabular-nums text-[13px] font-semibold text-ink">{inr(it.line_total_paise)}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* The FROZEN money. */}
      <div className="mt-3 space-y-2 rounded-2xl border border-surface-border bg-surface px-4 py-3">
        <Row label="Item subtotal" value={inr(view.totals.subtotal_paise)} />
        {view.totals.discount_paise > 0 ? <Row label="Discount" value={`− ${inr(view.totals.discount_paise)}`} accent /> : null}
        <Row label="Delivery charges" value={view.totals.shipping_paise === 0 ? 'Free' : inr(view.totals.shipping_paise)} />
        <Row label="GST" value={inr(view.totals.tax_paise)} />
        <div className="my-1 h-px bg-surface-border" />
        <Row label="Order total" value={inr(view.totals.grand_paise)} strong />
        {walletApplied > 0 ? (
          <Row label="Paid from wallet" value={`− ${inr(walletApplied)}`} accent />
        ) : null}
        <Row label={walletApplied > 0 ? 'Pay online now' : 'To pay'} value={inr(online)} strong />
        {walletApplied > 0 ? (
          <p className="pt-0.5 text-[11.5px] text-success">{inr(walletApplied)} held for this order — safe, released if the payment doesn’t complete.</p>
        ) : null}
      </div>

      {!resumable ? (
        <div className="mt-3 rounded-xl border border-signal/30 bg-signal/5 px-4 py-3 text-[13px] text-ink">
          {blockMessage}
        </div>
      ) : null}

      <div className="mt-5 space-y-3">
        {resumable ? (
          <button
            onClick={onContinue}
            disabled={busy}
            className="w-full rounded-xl bg-brand px-6 py-3.5 text-sm font-semibold text-white active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? 'Opening secure payment…' : `Continue payment · ${inr(online)}`}
          </button>
        ) : null}
        <button
          onClick={resumable ? onChangeItems : onStartNewOrder}
          disabled={busy}
          className={`w-full rounded-xl px-6 py-3 text-sm font-semibold active:scale-[0.99] disabled:opacity-60 ${
            resumable ? 'bg-surface-strong text-ink' : 'bg-brand text-white'
          }`}
        >
          {resumable ? 'Change items' : 'Start a new order'}
        </button>
        <p className="text-center text-[11.5px] text-ink-muted">Payments are handled by AKT’s payment partner.</p>
      </div>
    </div>
  );
}
