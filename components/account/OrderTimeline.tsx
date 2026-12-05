import type { OrderDetail, OrderStage } from '@/lib/orders-api';
import { formatOrderDate } from '@/lib/order-format';

/**
 * Order progress — Confirmed → Packed → Shipped. There is NO "Delivered" step here: order_status
 * stops at 3, and delivery truth comes only from the courier (shown in the tracking block). Only
 * `placedAt` and `shippedAt` carry real timestamps; a reached step with no clock shows "Done" rather
 * than inventing a time (the server stores no distinct packed clock).
 */
const RANK: Record<OrderStage, number> = { placed: 0, confirmed: 1, packed: 2, shipped: 3 };

export function OrderTimeline({ detail }: { detail: OrderDetail }) {
  const rank = detail.paid ? Math.max(RANK[detail.stage], 1) : RANK[detail.stage];
  const steps = [
    { label: 'Order confirmed', need: 1, at: detail.timeline.placedAt },
    { label: 'Packed', need: 2, at: detail.timeline.packedAt },
    { label: 'Shipped', need: 3, at: detail.timeline.shippedAt },
  ];
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const done = rank >= s.need;
        const last = i === steps.length - 1;
        return (
          <li key={s.label} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={`mt-1 h-3.5 w-3.5 rounded-full border-2 ${done ? 'border-success bg-success' : 'border-surface-border bg-surface'}`} aria-hidden />
              {!last && <span className={`w-0.5 flex-1 ${done ? 'bg-success' : 'bg-surface-border'}`} aria-hidden />}
            </div>
            <div className={`pb-4 ${last ? 'pb-0' : ''}`}>
              <div className={`text-sm font-semibold ${done ? 'text-ink' : 'text-ink-muted'}`}>{s.label}</div>
              <div className="text-[12.5px] text-ink-muted">{done ? (s.at ? formatOrderDate(s.at) : 'Done') : 'Pending'}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
