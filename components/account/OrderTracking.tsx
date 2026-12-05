'use client';

import { useEffect, useState } from 'react';
import type { OrderTracking as Tracking } from '@/lib/orders-api';
import { formatOrderDate } from '@/lib/order-format';

/**
 * Tracking block. Live courier scans are available only for Shiprocket shipments (~4%, behind the
 * app_native_tracking flag); every other order falls back to the external tracking link. `delivered`
 * is the courier's own word (delivered_date / "Delivered") — never inferred from order_status.
 */
export function OrderTracking({ orderId, trackingLink }: { orderId: string; trackingLink: string | null }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<Tracking>({ trackingUrl: null, shipment: null });
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/orders/${encodeURIComponent(orderId)}/track`, { cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (j?.ok) {
          setData(j.data.tracking as Tracking);
          setState('ready');
        } else setState('error');
      } catch {
        if (alive) setState('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [orderId]);

  if (state === 'loading') {
    return <div className="h-5 w-40 animate-pulse rounded bg-surface-alt" aria-label="Loading tracking" />;
  }

  const url = data.trackingUrl ?? trackingLink;
  const ship = data.shipment;

  if (ship && (ship.scans.length > 0 || ship.currentStatus)) {
    const tone = ship.delivered ? 'bg-success-soft text-success' : 'bg-signal-soft text-signal';
    const scans = showAll ? ship.scans : ship.scans.slice(0, 5);
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>
            {ship.delivered ? `Delivered${ship.deliveredDate ? ` · ${formatOrderDate(ship.deliveredDate, false)}` : ''}` : ship.currentStatus || 'In transit'}
          </span>
          {!ship.delivered && ship.etd && <span className="text-[12.5px] text-ink-muted">Expected {formatOrderDate(ship.etd, false)}</span>}
        </div>
        {ship.awb && (
          <div className="text-[12.5px] text-ink-muted">
            {ship.courierName || 'Courier'} · AWB <span className="font-semibold text-ink-soft">{ship.awb}</span>
          </div>
        )}
        {ship.scans.length > 0 && (
          <ol className="flex flex-col gap-2.5 border-t border-surface-border pt-3">
            {scans.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-brand' : 'bg-surface-border'}`} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">{s.activity}</span>
                  <span className="block text-[12px] text-ink-muted">{[s.location, formatOrderDate(s.date)].filter(Boolean).join(' · ')}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
        {ship.scans.length > 5 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="self-start text-[13px] font-semibold text-brand-700 hover:underline">
            {showAll ? 'Show less' : `Show all ${ship.scans.length} updates`}
          </button>
        )}
      </div>
    );
  }

  if (url) {
    return (
      <div className="flex flex-col gap-2">
        <div className="text-[12.5px] text-ink-muted">Order reference <span className="font-semibold text-ink-soft">#{orderId}</span></div>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex w-max items-center gap-2 rounded-lg border border-brand-400 px-4 py-2 text-sm font-semibold text-brand hover:bg-brand/5">
          Open full tracking ↗
        </a>
      </div>
    );
  }

  return <p className="text-[13px] text-ink-soft">Tracking will appear here once your order is dispatched.</p>;
}
