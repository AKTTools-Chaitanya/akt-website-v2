import Image from 'next/image';
import { SelectItemLink } from './SelectItemLink';
import type { Product } from '@/lib/types';
import { priceView, formatINR, firstImage, inStock } from '@/lib/price';
import { productUrl, bench } from '@/lib/config';
import { QuickAdd } from './QuickAdd';

export type Badge = { label: string; tone?: 'brand' | 'green' | 'amber' | 'ink' };

/**
 * Product card — reproduces the New App shelf card (src/design-system/primitives/ProductCard.tsx):
 * ONE hairline border around the whole card on white, radius 20, NO shadow (photography carries the
 * weight). Square photo plate, a solid-red discount pill top-left, a 2-line name, then price + struck
 * MRP, and "Save ₹X" in red beside the add. Red is reserved for the badge/saving/CTA — never nav.
 *
 * The optional `badge` (e.g. a "New" tag) maps to the plate's tag slot when the card is not on sale.
 */
export function ProductCard({ p, badge, listName }: { p: Product; badge?: Badge; listName?: string }) {
  const pv = priceView(p);
  const img = firstImage(p.pro_image);
  const available = inStock(p);
  const qty = Number(p.qty) || 0;
  const lowStock = available && qty <= bench.lowStockThreshold;
  const savings = pv.onSale && pv.mrp > pv.price ? pv.mrp - pv.price : 0;
  // GA4 select_item payload (no brand/category name on a listing Product — omitted, not fabricated).
  const selItem = { item_id: String(p.pro_id), item_name: p.pro_name, price: pv.price };

  return (
    <div className="group flex h-full flex-col rounded-card border border-surface-border bg-surface p-1.5">
      <SelectItemLink href={productUrl(p.pro_url)} className="flex flex-1 flex-col" item={selItem} listName={listName}>
        {/* Photo plate — square, NO border of its own (the card's one border encloses it, like the
            New App: two nested outlines read as heavy). Keeps only its rounded corners. */}
        <div className="relative aspect-square overflow-hidden rounded-[10px] bg-surface">
          {img ? (
            <Image src={img} alt={p.pro_name} fill sizes="(max-width: 640px) 46vw, 240px" className="object-contain p-2.5" />
          ) : (
            <div className="flex h-full items-center justify-center text-[12px] text-ink-muted">No image</div>
          )}

          {/* Discount badge — solid AKT red pill, white bold text (Chip kind="discount"). */}
          {available && pv.onSale ? (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-brand px-2 py-1 text-[12px] font-bold leading-none text-white">
              {pv.discountPct}% off
            </span>
          ) : badge && available ? (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-surface-alt px-2.5 py-1 text-[12px] font-bold leading-none text-ink">
              {badge.label}
            </span>
          ) : null}

          {/* Wishlist heart — white disc, top-right (opt-in visual parity with the app). */}
          <button type="button" aria-label="Add to wishlist" className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-ink-muted transition hover:text-brand">
            <svg className="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20.8 6.6a5 5 0 0 0-8.8-2.2A5 5 0 0 0 3.2 6.6c0 4.4 8.8 10 8.8 10s8.8-5.6 8.8-10Z" /></svg>
          </button>

          {!available && (
            <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-[11px] font-bold text-white">Sold out</span>
          )}
        </div>

        {/* Name — 13/16, two lines reserved so the price lands at the same point on every card. */}
        <p className="mt-1.5 line-clamp-2 min-h-[32px] px-0.5 text-[13px] font-normal leading-[16px] text-ink">{p.pro_name}</p>
        {Number((p as { min_order?: number }).min_order) > 1 && (
          <p className="px-0.5 text-[12px] leading-[16px] text-ink-muted">Pack of {(p as { min_order?: number }).min_order}</p>
        )}

        {/* Price — 14 bold now-price + struck 14 muted MRP, baseline aligned. */}
        <div className="mt-1 flex items-baseline gap-1.5 px-0.5">
          <span className="text-[14px] font-bold leading-[16px] text-ink">{formatINR(pv.price)}</span>
          {pv.onSale && <span className="text-[14px] leading-[16px] text-ink-muted line-through">{formatINR(pv.mrp)}</span>}
        </div>
      </SelectItemLink>

      {/* Saving (red) + add — one row, matching the app's action row. */}
      <div className="mt-1 flex items-center justify-between gap-1.5 px-0.5 pb-0.5">
        <span className="min-w-0 truncate text-[12px] leading-[16px]">
          {!available ? (
            <span className="text-ink-muted">Sold out</span>
          ) : savings > 0 ? (
            <span className="text-brand">Save {formatINR(savings)}</span>
          ) : lowStock ? (
            <span className="text-signal">Only {qty} left</span>
          ) : null}
        </span>
        <QuickAdd
          item={{ id: String(p.pro_id ?? (p as { id?: string }).id), name: p.pro_name, price: pv.price, image: img, slug: p.pro_url }}
          disabled={!available}
        />
      </div>
    </div>
  );
}
