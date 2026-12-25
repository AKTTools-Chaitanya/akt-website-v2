import Image from 'next/image';
import { SelectItemLink } from './SelectItemLink';
import type { Product } from '@/lib/types';
import { priceView, formatINR, firstImage, inStock } from '@/lib/price';
import { productUrl, bench } from '@/lib/config';
import { QuickAdd } from './QuickAdd';
import { WishlistButton } from './WishlistButton';

export type Badge = { label: string; tone?: 'brand' | 'green' | 'amber' | 'ink' };

/**
 * Product card — reproduces the New App shelf card (src/design-system/primitives/ProductCard.tsx):
 * ONE hairline border around the whole card on white, radius 20, NO shadow (photography carries the
 * weight). Square photo plate, a solid-red discount pill top-left, a 2-line name, then price + struck
 * MRP, and "Save ₹X" in red beside the add. Red is reserved for the badge/saving/CTA — never nav.
 *
 * The optional `badge` (e.g. a "New" tag) maps to the plate's tag slot when the card is not on sale.
 */
export function ProductCard({ p, badge, listName, meta }: { p: Product; badge?: Badge; listName?: string; meta?: string }) {
  const pv = priceView(p);
  const img = firstImage(p.pro_image);
  const available = inStock(p);
  const qty = Number(p.qty) || 0;
  const lowStock = available && qty <= bench.lowStockThreshold;
  const savings = pv.onSale && pv.mrp > pv.price ? pv.mrp - pv.price : 0;
  // GA4 select_item payload (no brand/category name on a listing Product — omitted, not fabricated).
  const selItem = { item_id: String(p.pro_id), item_name: p.pro_name, price: pv.price };

  return (
    <div className="group flex h-full flex-col rounded-card border border-surface-border bg-surface p-1.5 [container-type:inline-size] [container-name:qa-card]">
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

          {/* Wishlist heart — white disc, top-right; functional add/remove (G3.5), membership app-wide. */}
          <WishlistButton product={p} />

          {!available && (
            <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-[11px] font-bold text-white">Sold out</span>
          )}
        </div>

        {/* Name — 13/16, two lines reserved so the price lands at the same point on every card. */}
        <p className="mt-1.5 line-clamp-2 min-h-[32px] px-0.5 text-[13px] font-normal leading-[16px] text-ink">{p.pro_name}</p>
        {Number((p as { min_order?: number }).min_order) > 1 && (
          <p className="px-0.5 text-[12px] leading-[16px] text-ink-muted">Pack of {(p as { min_order?: number }).min_order}</p>
        )}
        {/* "Order again" history line ("4 orders · Mar 2026") — rendered only when provided, so every
            other card call site (where meta is undefined) is visually unchanged. Mirrors the New App's
            per-card buy-again meta. */}
        {meta && <p className="truncate px-0.5 text-[12px] leading-[16px] text-ink-muted">{meta}</p>}

        {/* Price — 14 bold now-price + struck 14 muted MRP. `flex-wrap` lets the struck MRP drop to a
            second line on the narrowest cards instead of running past the card's border. */}
        <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 px-0.5">
          <span className="text-[14px] font-bold leading-[16px] text-ink">{formatINR(pv.price)}</span>
          {pv.onSale && <span className="text-[14px] leading-[16px] text-ink-muted line-through">{formatINR(pv.mrp)}</span>}
        </div>
      </SelectItemLink>

      {/* Saving / stock note + Add control on ONE wrapping row. The note (sold-out / saving / low-stock,
          same priority as before) keeps its full width — it never shrinks or truncates — and the Add
          control sits to the right (ml-auto). The card stays compact when both fit (matching the current
          one-row height), and the control drops to its own line only when a long saving (e.g.
          "Save ₹16,402") or the expanded − n + stepper can't share the row. A card with no note keeps the
          button on the right. The Add button / stepper itself is unchanged. */}
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-0.5 pb-0.5">
        {(!available || savings > 0 || lowStock) && (
          <span className="shrink-0 whitespace-nowrap text-[12px] leading-[16px]">
            {!available ? (
              <span className="text-ink-muted">Sold out</span>
            ) : savings > 0 ? (
              <span className="text-brand">Save {formatINR(savings)}</span>
            ) : (
              <span className="text-signal">Only {qty} left</span>
            )}
          </span>
        )}
        <span className="ml-auto flex shrink-0">
          <QuickAdd
            item={{
              id: String(p.pro_id ?? (p as { id?: string }).id), name: p.pro_name, price: pv.price, image: img, slug: p.pro_url,
              minOrder: Number((p as { min_order?: number }).min_order) || undefined,
              jumpValue: Number((p as { jump_value?: number }).jump_value) || undefined,
            }}
            disabled={!available}
          />
        </span>
      </div>
    </div>
  );
}
