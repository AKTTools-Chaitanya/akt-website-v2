import Image from 'next/image';
import Link from 'next/link';
import type { OrderDetail } from '@/lib/orders-api';
import { formatINR } from '@/lib/price';
import { formatOrderDate } from '@/lib/order-format';
import { StatusBadge } from './StatusBadge';
import { OrderTimeline } from './OrderTimeline';
import { OrderTracking } from './OrderTracking';

/**
 * Order detail (Option A). Read-only in Step 1: no reorder (it would modify the cart) and no
 * "Continue payment"/resume (payment recovery is a later phase). The money block follows the New App
 * rule — items + shipping = total, with GST shown as INCLUDED, never added as a separate line; the
 * Discount row appears only when there is one. Invoice is offered for PAID orders only.
 */
function Thumb({ src, alt }: { src: string; alt: string }) {
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-surface-border bg-surface-alt">
      {src ? (
        <Image src={src} alt="" aria-hidden width={56} height={56} className="h-full w-full object-contain p-1.5" />
      ) : (
        <svg className="h-6 w-6 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7" /></svg>
      )}
      <span className="sr-only">{alt}</span>
    </span>
  );
}

export function OrderDetailView({ detail }: { detail: OrderDetail }) {
  const m = detail.money;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">#{detail.id}</h1>
          {detail.placedAt && <p className="text-[12.5px] text-ink-muted">Placed {formatOrderDate(detail.placedAt)}</p>}
        </div>
        <StatusBadge paid={detail.paid} stage={detail.stage} />
      </div>

      {!detail.paid && (
        <div className="rounded-xl border border-signal-soft bg-signal-soft/50 px-4 py-3 text-[13px] text-signal">
          This order is awaiting payment. <strong>Nothing has been charged yet.</strong>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_minmax(300px,340px)]">
        {/* Items + address */}
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-surface-border bg-surface p-5">
            <h2 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Items ({detail.lines.length})</h2>
            <ul className="divide-y divide-surface-border">
              {detail.lines.map((it, i) => (
                <li key={i} className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0">
                  <Thumb src={it.image} alt={it.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink">{it.name}</span>
                    {/* Unit price × qty, so the per-line amount on the right reads as the line TOTAL
                        (not the unit price). For qty 1 the two are equal, so just show "Qty 1". */}
                    <span className="block text-xs text-ink-muted tabular-nums">
                      {it.qty > 1 ? `${formatINR(it.price)} × ${it.qty}` : `Qty ${it.qty}`}
                    </span>
                  </span>
                  <span className="shrink-0 font-black tabular-nums tracking-tight">{formatINR(it.price * it.qty)}</span>
                </li>
              ))}
            </ul>
          </section>

          {detail.shippingAddress && (
            <section className="rounded-2xl border border-surface-border bg-surface p-5">
              <h2 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Delivery address</h2>
              <p className="text-sm text-ink-soft">{detail.shippingAddress}</p>
            </section>
          )}
        </div>

        {/* Summary / timeline / tracking / invoice */}
        <aside className="flex flex-col gap-5">
          <section className="rounded-2xl border border-surface-border bg-surface p-5">
            <h2 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Payment summary</h2>
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-soft">Items ({detail.lines.length})</dt><dd className="tabular-nums">{formatINR(m.items)}</dd></div>
              {m.discount > 0 && (
                <div className="flex justify-between"><dt className="text-ink-soft">Discount</dt><dd className="tabular-nums text-success">− {formatINR(m.discount)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-ink-soft">Shipping</dt><dd className="tabular-nums">{m.shipping > 0 ? formatINR(m.shipping) : 'Free'}</dd></div>
              <div className="mt-1 flex items-baseline justify-between border-t border-surface-border pt-3">
                <dt className="font-semibold">{detail.paid ? 'Total paid' : 'Order total'}</dt>
                <dd className="text-lg font-black tabular-nums tracking-tight">{formatINR(m.total)}</dd>
              </div>
            </dl>
            {m.gst > 0 && <p className="mt-1 text-[12px] text-ink-muted">Incl. GST {formatINR(m.gst)}</p>}
          </section>

          <section className="rounded-2xl border border-surface-border bg-surface p-5">
            <h2 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Progress</h2>
            <OrderTimeline detail={detail} />
          </section>

          {detail.paid && (
            <section className="rounded-2xl border border-surface-border bg-surface p-5">
              <h2 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Tracking</h2>
              <OrderTracking orderId={detail.id} trackingLink={detail.trackingLink} />
            </section>
          )}

          {detail.paid && (
            <Link
              href={`/account/orders/${encodeURIComponent(detail.id)}/invoice`}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-400 py-3 text-sm font-semibold text-brand hover:bg-brand/5"
            >
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 16h6" /></svg>
              View / download invoice
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
