'use client';

/**
 * Consent-gated dataLayer helpers. All GA4 / Google Ads / Merchant events flow through GTM so tags
 * can be managed without redeploys, and everything respects Consent Mode v2 (default denied →
 * granted only after the user accepts). BigQuery-ready via GA4's native export.
 */

type DL = Record<string, unknown>;

function dataLayer(): DL[] {
  if (typeof window === 'undefined') return [];
  const w = window as unknown as { dataLayer?: DL[] };
  w.dataLayer = w.dataLayer || [];
  return w.dataLayer;
}

export function gtmPush(event: DL): void {
  dataLayer().push(event);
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

/** GA4 Enhanced-Ecommerce events (names match GA4 recommended events exactly). */
export const track = {
  viewItem(item: AnalyticsItem) {
    gtmPush({ event: 'view_item', ecommerce: { currency: 'INR', value: item.price, items: [item] } });
  },
  selectItem(item: AnalyticsItem, listName?: string) {
    gtmPush({ event: 'select_item', ecommerce: { item_list_name: listName, items: [item] } });
  },
  addToCart(item: AnalyticsItem) {
    gtmPush({
      event: 'add_to_cart',
      ecommerce: { currency: 'INR', value: (item.price ?? 0) * (item.quantity ?? 1), items: [item] },
    });
  },
  removeFromCart(item: AnalyticsItem) {
    gtmPush({ event: 'remove_from_cart', ecommerce: { currency: 'INR', items: [item] } });
  },
  viewCart(items: AnalyticsItem[]) {
    gtmPush({ event: 'view_cart', ecommerce: { currency: 'INR', value: itemsValue(items), items } });
  },
  beginCheckout(items: AnalyticsItem[], extras?: EcommerceExtras) {
    gtmPush({ event: 'begin_checkout', ecommerce: { currency: 'INR', value: itemsValue(items), ...extraFields(extras), items } });
  },
  purchase(transactionId: string, items: AnalyticsItem[], extras?: EcommerceExtras) {
    gtmPush({
      event: 'purchase',
      ecommerce: { transaction_id: transactionId, currency: 'INR', value: itemsValue(items), ...extraFields(extras), items },
    });
  },
  search(term: string) {
    gtmPush({ event: 'search', search_term: term });
  },
  // Micro-conversions that Google Ads can optimise toward:
  whatsappClick() {
    gtmPush({ event: 'contact', method: 'whatsapp' });
  },
  signUp(method = 'otp') {
    gtmPush({ event: 'sign_up', method });
  },
};

/** Separate analytics vs advertising consent — accepting analytics NEVER implies advertising. */
export interface ConsentState {
  analytics: boolean;
  ads: boolean;
}

/**
 * Consent Mode v2 update — call when the user makes/changes a choice. `analytics_storage` follows the
 * analytics choice; the three ad signals follow the ads choice, independently. Persisted as JSON so a
 * prior choice is restored on return; url_passthrough + ads_data_redaction keep modeling while denied.
 * Consent is NEVER granted automatically — only this call, from an explicit user action, grants it.
 */
export function updateConsent(choice: ConsentState): void {
  const analytics = choice.analytics ? 'granted' : 'denied';
  const ads = choice.ads ? 'granted' : 'denied';
  const consent = { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: analytics };
  gtmPush({ event: 'consent_update', consent });
  const w = window as unknown as { gtag?: (...a: unknown[]) => void };
  w.gtag?.('consent', 'update', consent);
  try {
    localStorage.setItem('akt_consent', JSON.stringify(choice));
  } catch {
    /* ignore */
  }
}
