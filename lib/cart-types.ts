import type { Address } from './addresses-api';

/**
 * Shared cart/checkout view types, consumed by the react-api adapters and the UI. These describe the
 * SHAPES the website renders; they are backend-agnostic (the storefront_v2 client that originally
 * declared them has been removed). Amounts are paise unless a `display.*` field says otherwise.
 */

export interface CartLine {
  pid: number;
  parent_id: number;
  qty: number;
  name: string;
  slug: string;
  image: string;
  unit_paise: number;
  mrp_paise: number;
  line_total_paise: number;
  line_gst_paise: number;
  available: number;
  in_stock: boolean;
  low_stock: boolean;
  min_order: number;
  max_order: number;
  jump_value: number;
  status: number;
}

/**
 * A line the server moved to `out_of_stock_items` — shown to the customer (by name) so they know
 * WHICH item to remove, kept in the cart, but never charged. `name`/`image` come straight from the
 * backend's own `product_name`/`product_image` (the same fields a normal cart line carries); the
 * New App names these on both its cart and review screens and the website must match.
 */
export interface UnavailableLine {
  pid: number;
  qty: number;
  name: string;
  image: string;
  reason: string;
}

export interface CartSummary {
  items: CartLine[];
  unavailable: UnavailableLine[];
  notices: Array<{ pid: number; from: number; to: number; reason: string }>;
  totals: {
    subtotal_paise: number; promo_paise: number; coupon_paise: number; shipping_paise: number;
    taxable_paise: number; gst_paise: number; goods_paise: number; grand_paise: number;
    mrp_paise: number; savings_paise: number;
  };
  display: { subtotal: number; discount: number; gst: number; shipping: number; grand: number; savings: number };
  count: number;
  total_weight: number;
  /** Wallet balance the backend already returns on api-get-cart (`wallet_amount`). Shown on the cart
   *  as a "use it at checkout" hint only — it is NOT applied here; wallet application stays on checkout. */
  wallet_balance_paise: number;
  cart_hash: string;
  coupon?: { code: string | null; discount_paise: number; invalidated: boolean };
  mov: { required_paise: number; met: boolean; shortfall_paise: number };
}

export interface EligibleCoupon {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  max: number | null;
  min_order: number;
  /** `validity_till` from the server, for the sheet's "Valid till" line; null when absent/malformed. */
  valid_till?: string | null;
  /** the server's `already_used` — one use per customer, for good. Drives the sheet's "Used" tab and
   *  keeps a spent coupon out of the RewardsTrack offer. Absent/false = still open to this customer. */
  already_used?: boolean;
}

export interface ShippingOption { id: string; name: string; rate_paise: number; eta: string }

export interface CheckoutSummary {
  changed: boolean;
  ready: boolean;
  reasons: string[];
  /** AKT-ONESCREEN: a resumable, same-basket outstanding order exists (the one-screen resume signal —
   *  drives the "Previous payment is pending" note + "Continue payment" label). Absent on older servers. */
  resumable?: boolean;
  cart_hash: string;
  items: CartLine[];
  unavailable: UnavailableLine[];
  coupon?: { code: string | null; discount_paise: number; invalidated: boolean };
  address: Address | null;
  shipping: ShippingOption | null;
  /** All courier options the backend returned for this address + weight (api-show-courier-charges).
   *  `shipping` is the one currently selected/priced; the UI lets the customer pick another, which
   *  re-prices server-side. Empty when there is no address yet or the pincode is unserviceable. */
  shipping_options: ShippingOption[];
  gst: { company: string; number: string; valid: boolean };
  /** `held_paise` is wallet money reserved against an in-progress (outstanding, non-terminal) order —
   *  it is NOT spendable now but is safe and is released if that payment never completes. `outstanding`
   *  is true when such an order exists for this basket. These let the UI distinguish "available" from
   *  "held", so it never shows a bare, misleading "₹0 available" while money is held (New App AKT-H2UI). */
  wallet: { available_paise: number; enabled: boolean; applied_paise: number; online_paise: number; combined_enabled: boolean; held_paise: number; outstanding: boolean };
  mov: { required_paise: number; met: boolean; shortfall_paise: number };
  totals: { subtotal_paise: number; discount_paise: number; shipping_paise: number; tax_paise: number; grand_paise: number };
  display: { subtotal: number; discount: number; shipping: number; tax: number; grand: number };
}

export interface PlaceResult {
  order_id: string;
  status: string;
  payable: { amount_paise: number; currency: string };
  payment: { provider: string; session_id: string | null; pending: boolean };
}
