'use client';

/**
 * GA4 analytics helpers — old-site parity. Events are sent straight to Google Analytics 4 via
 * gtag('event', …) (there is no Google Tag Manager and no Consent Mode gate; the legacy akinfotools.com
 * ran GA + Meta for every visitor with no consent default). The gtag() function is installed by the GA4
 * loader in components/Analytics.tsx; when it is absent (non-indexable build, or the script blocked)
 * every helper is a safe no-op.
 *
 * Events carry PRODUCT data ONLY — never a name, phone, email, address or any other PII. `value` is
 * Σ(price × qty) in ₹, EXCLUDING shipping and tax, which travel in their own fields (GA4 convention).
 */

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Send a GA4 event. No-op on the server or when gtag is not installed. */
function ga4Event(name: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.gtag?.('event', name, params ?? {});
}

/** Map a cart line / product to a GA4 ecommerce item. */
export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price?: number;
  item_brand?: string;
  item_category?: string;
  quantity?: number;
}

/** Non-item ecommerce fields reported SEPARATELY from `value` (GA4 convention). */
export interface EcommerceExtras {
  shipping?: number; // delivery charge in ₹ — never folded into value
  tax?: number; // GST in ₹ (AKT prices are GST-inclusive; reported for transparency)
  coupon?: string;
}

/**
 * GA4 `value` = Σ(item price × quantity), in ₹. It EXCLUDES shipping and tax, which travel in their
 * own fields. (AKT selling prices are GST-inclusive, so the item price is what the customer pays per
 * unit; GST is additionally surfaced via `tax` for reporting, never added on top of value.)
 */
function itemsValue(items: AnalyticsItem[]): number {
  return Math.round(items.reduce((s, it) => s + (it.price ?? 0) * (it.quantity ?? 1), 0) * 100) / 100;
}

function extraFields(e?: EcommerceExtras): Record<string, number | string> {
  const o: Record<string, number | string> = {};
  if (e?.shipping != null) o.shipping = e.shipping;
  if (e?.tax != null) o.tax = e.tax;
  if (e?.coupon) o.coupon = e.coupon;
  return o;
}

/** GA4 Enhanced-Ecommerce events (names + params match GA4 recommended events exactly). */
export const track = {
  viewItem(item: AnalyticsItem) {
    ga4Event('view_item', { currency: 'INR', value: item.price, items: [item] });
  },
  selectItem(item: AnalyticsItem, listName?: string) {
    ga4Event('select_item', { item_list_name: listName, items: [item] });
  },
  addToCart(item: AnalyticsItem) {
    ga4Event('add_to_cart', { currency: 'INR', value: (item.price ?? 0) * (item.quantity ?? 1), items: [item] });
  },
  removeFromCart(item: AnalyticsItem) {
    ga4Event('remove_from_cart', { currency: 'INR', items: [item] });
  },
  viewCart(items: AnalyticsItem[]) {
    ga4Event('view_cart', { currency: 'INR', value: itemsValue(items), items });
  },
  beginCheckout(items: AnalyticsItem[], extras?: EcommerceExtras) {
    ga4Event('begin_checkout', { currency: 'INR', value: itemsValue(items), ...extraFields(extras), items });
  },
  purchase(transactionId: string, items: AnalyticsItem[], extras?: EcommerceExtras) {
    ga4Event('purchase', { transaction_id: transactionId, currency: 'INR', value: itemsValue(items), ...extraFields(extras), items });
  },
  search(term: string) {
    ga4Event('search', { search_term: term });
  },
  // Micro-conversions that Google Ads can optimise toward:
  whatsappClick() {
    ga4Event('contact', { method: 'whatsapp' });
  },
  // The WhatsApp Channel (news, not support). `placement` only: no customer data.
  channelView(placement: string) {
    ga4Event('whatsapp_channel_promo_view', { placement });
  },
  channelTap(placement: string) {
    ga4Event('whatsapp_channel_join_click', { placement });
  },
  channelClose(placement: string) {
    ga4Event('whatsapp_channel_promo_dismiss', { placement });
  },
  signUp(method = 'otp') {
    ga4Event('sign_up', { method });
  },
};
