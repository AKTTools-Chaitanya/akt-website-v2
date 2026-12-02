'use client';

import { useEffect, useRef } from 'react';
import { track, type AnalyticsItem, type EcommerceExtras, type ConsentState } from './gtm';
import type { CartLine } from './cart-types';

/**
 * GA4 ecommerce wiring (Phase 2). Pure mappers + fire-once guards + the backend-authoritative
 * purchase gate, all unit-tested. Event PUSHES live in `lib/gtm.ts` (Consent Mode v2 gates GA4
 * storage at the tag level — events carry product data ONLY, never PII).
 *
 * IMPORTANT (no fabrication): brand/category are NOT present on cart lines/items, so cart-derived
 * events omit them. Only the PDP (server-resolved) can supply item_brand/item_category.
 */

const paise = (n: number) => Math.round(n) / 100;

/** A cart/checkout line → GA4 item. No brand/category (absent on CartLine). */
export function itemFromCartLine(l: CartLine): AnalyticsItem {
  return { item_id: String(l.pid), item_name: l.name, price: paise(l.unit_paise), quantity: l.qty };
}

/** A UI cart item (lib/cart CartItem shape) → GA4 item. */
export function itemFromCartItem(i: { id: string; name: string; price: number; qty: number }): AnalyticsItem {
  return { item_id: String(i.id), item_name: i.name, price: i.price, quantity: i.qty };
}

/** Sum of line values (price × qty) in rupees — used where a server grand total isn't the right figure. */
export function itemsValue(items: AnalyticsItem[]): number {
  return Math.round(items.reduce((s, it) => s + (it.price ?? 0) * (it.quantity ?? 1), 0) * 100) / 100;
}

/* ----------------------------------------------- purchase gate (backend-authoritative) ----------- */

/** The /api/payment/status envelope this gate trusts. */
export interface PaymentStatusResp {
  ok?: boolean;
  data?: { order_id?: string; order_status?: string; paid?: boolean; pending?: boolean; terminal?: boolean };
}

/**
 * purchase may fire ONLY when the backend says the order is PAID. ACTIVE/PENDING, TERMINATED,
 * EXPIRED, USER_DROPPED, an unreadable status (ok:false) or any non-PAID word → NEVER. This reads
 * only `data.paid`, which the status route sets strictly to `order_status === 'PAID'` (the backend's
 * sole positive-payment signal). It never infers PAID from an SDK callback, a redirect or a message.
 */
export function purchaseEligible(resp: PaymentStatusResp | null | undefined): boolean {
  return resp?.ok === true && resp.data?.paid === true;
}

/** Persistent per-transaction dedup — survives refresh, retry and navigation (localStorage). */
const PURCHASE_KEY = (orderId: string) => `akt_purchase_fired_${orderId}`;

export function wasPurchaseFired(orderId: string): boolean {
  try {
    return localStorage.getItem(PURCHASE_KEY(orderId)) === '1';
  } catch {
    return false; // storage blocked → fall through; the in-memory guard still prevents same-session dupes
  }
}

export function markPurchaseFired(orderId: string): void {
  try {
    localStorage.setItem(PURCHASE_KEY(orderId), '1');
  } catch {
    /* ignore */
  }
}

/**
 * Fire purchase exactly once for an order, and only on backend-confirmed PAID. Returns whether it
 * fired. Safe to call repeatedly (poll/refresh/navigation) — dedup is persistent by transaction id.
 */
export function firePurchaseIfPaid(args: {
  status: PaymentStatusResp | null | undefined;
  orderId: string;
  items: AnalyticsItem[];
  extras?: EcommerceExtras; // shipping/tax/coupon — value is computed from items (Σ price×qty)
}): boolean {
  if (!purchaseEligible(args.status)) return false;
  if (!args.orderId || wasPurchaseFired(args.orderId)) return false;
  markPurchaseFired(args.orderId);
  track.purchase(args.orderId, args.items, args.extras);
  return true;
}

/* ----------------------------------------------- consent (Consent Mode v2) ----------------------- */

/**
 * The customer's stored choice, if any. Default (no choice) is null → banner shown, consent DENIED.
 * Accepts the current JSON shape and the legacy 'granted'/'denied' strings (older grants, where both
 * analytics and ads moved together).
 */
export function readStoredConsent(): ConsentState | null {
  try {
    const v = localStorage.getItem('akt_consent');
    if (!v) return null;
    if (v === 'granted') return { analytics: true, ads: true };
    if (v === 'denied') return { analytics: false, ads: false };
    const p = JSON.parse(v) as Partial<ConsentState>;
    if (typeof p?.analytics === 'boolean' && typeof p?.ads === 'boolean') return { analytics: p.analytics, ads: p.ads };
    return null;
  } catch {
    return null;
  }
}

/** Re-apply a previously stored choice to Consent Mode on load (so the choice persists across visits). */
export function applyStoredConsent(): ConsentState | null {
  const choice = readStoredConsent();
  if (!choice) return null;
  const analytics = choice.analytics ? 'granted' : 'denied';
  const ads = choice.ads ? 'granted' : 'denied';
  const w = window as unknown as { gtag?: (...a: unknown[]) => void };
  w.gtag?.('consent', 'update', { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: analytics });
  return choice;
}

/* ----------------------------------------------- fire-once hook -------------------------------- */

/** Fire `fn` once per mount when `ready` first becomes true (view_item, view_cart, begin_checkout). */
export function useTrackOnce(ready: boolean, fn: () => void): void {
  const fired = useRef(false);
  useEffect(() => {
    if (ready && !fired.current) {
      fired.current = true;
      fn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
