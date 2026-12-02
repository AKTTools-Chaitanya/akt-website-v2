'use client';

import { useEffect, useRef } from 'react';
import { firePurchaseIfPaid, type PaymentStatusResp } from '@/lib/analytics';
import type { AnalyticsItem, EcommerceExtras } from '@/lib/gtm';

/**
 * Fires GA4 `purchase` ONLY after the backend confirms the order is PAID, exactly once per order.
 *
 * It reads the authoritative `/api/payment/status` (order-level `order_status === 'PAID'`, ownership-
 * gated) and defers entirely to `firePurchaseIfPaid`: no SDK callback, redirect, success message,
 * PENDING/ACTIVE, USER_DROPPED, TERMINATED/EXPIRED or unreadable status can trigger purchase.
 * Dedup is persistent by transaction id, so refresh/retry/navigation never double-counts. Until the
 * payment leg lands (Group 2), a just-placed order is ACTIVE (reserved) → paid:false → nothing fires.
 */
export function PurchaseTracker({ orderId, items, extras }: { orderId: string; items: AnalyticsItem[]; extras?: EcommerceExtras }) {
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !orderId) return;
    checked.current = true;
    (async () => {
      try {
        const r = await fetch(`/api/payment/status?order_id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const status: PaymentStatusResp = await r.json();
        firePurchaseIfPaid({ status, orderId, items, extras });
      } catch {
        /* an unreadable status is NOT a purchase — stay silent */
      }
    })();
  }, [orderId, items, extras]);
  return null;
}
