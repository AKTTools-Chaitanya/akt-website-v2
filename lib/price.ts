import type { Product, PriceView } from './types';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(n: number): string {
  // Money-safety (ported from New App money.ts): a price that arrives as NaN/Infinity is an upstream
  // bug, but rendering "₹NaN" / "₹∞" into a money field reads as an unaccountable charge — worse. Guard
  // to ₹0, the same safe direction the New App takes.
  return inr.format(Number.isFinite(n) ? Math.round(n) : 0);
}

/**
 * Mirrors the storefront/feed rule: AKT sells at pro_discounted_price when > 0, else
 * pro_actual_price. price = MRP (strikethrough), sale price = what the customer pays.
 *
 * A running Bumper Deal arrives as `campaign_price`, and the API then sends the MRP in
 * pro_discounted_price. The cart charges campaign_price, so it is the price to show.
 */
export function priceView(p: Pick<Product, 'pro_actual_price' | 'pro_discounted_price'> & { campaign_price?: unknown }): PriceView {
  const mrp = Number(p.pro_actual_price) || 0;
  const deal = Math.round((Number(p.campaign_price) || 0) * 100) / 100;
  const disc = deal > 0 ? deal : Number(p.pro_discounted_price) || 0;
  const onSale = disc > 0 && disc < mrp;
  const price = onSale ? disc : (mrp > 0 ? mrp : disc);
  const discountPct = onSale && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return { mrp, price, onSale, discountPct };
}

export function firstImage(pro_image: string): string {
  return (pro_image || '').split(',').map((s) => s.trim()).filter(Boolean)[0] ?? '';
}

export function allImages(pro_image: string): string[] {
  return (pro_image || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Can a customer buy this? Stock below the minimum order quantity cannot be bought: the cart raises the
 * quantity to the minimum and then refuses it. The product file Google reads uses the same rule.
 */
export function inStock(p: { qty?: unknown; min_order?: unknown }): boolean {
  return Number(p.qty) >= Math.max(1, Number(p.min_order) || 1);
}
