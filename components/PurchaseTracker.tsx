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
 *
 * `confirmedPaid` (AKT-WALONLY): a fully wallet-funded order is confirmed PAID by the BACKEND at
 * placement (api-submit-checkout → sendOrderByWallet) and has NO Cashfree order, so
 * /api/payment/status can only answer "Order not found" (UNKNOWN) and the re-read would never fire.
 * When the place response already carried the backend's PAID, pass `confirmedPaid` so purchase fires
 * on that authoritative placement-time signal (NOT an SDK/client guess — there is no SDK on this
 * path). Dedup still applies, so this can never double-count against a status-driven fire.
 */
export function PurchaseTracker({ orderId, items, extras, confirmedPaid }: { orderId: string; items: AnalyticsItem[]; extras?: EcommerceExtras; confirmedPaid?: boolean }) {
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !orderId) return;
    checked.current = true;
    if (confirmedPaid) {
      // Backend already confirmed PAID at placement (wallet-only / recognised-paid duplicate) — fire on
      // that, since the status endpoint cannot resolve a gateway-less order. Still deduped by order id.
      firePurchaseIfPaid({ status: { ok: true, data: { order_id: orderId, order_status: 'PAID', paid: true } }, orderId, items, extras });
      return;
    }
    (async () => {
      try {
        const r = await fetch(`/api/payment/status?order_id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const status: PaymentStatusResp = await r.json();
        firePurchaseIfPaid({ status, orderId, items, extras });
      } catch {
        /* an unreadable status is NOT a purchase — stay silent */
      }
    })();
  }, [orderId, items, extras, confirmedPaid]);
  return null;
}
