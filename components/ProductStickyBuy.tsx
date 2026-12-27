'use client';

import { useCart, type CartItem } from '@/lib/cart';
import { track } from '@/lib/gtm';
import { itemFromCartItem } from '@/lib/analytics';
import { formatINR } from '@/lib/price';
import { addLabel, isPack, minimumLabel } from '@/lib/pack-label';

/**
 * PDP mobile sticky add bar (New-App parity). On <lg it pins the price + Add-to-cart to the bottom of
 * the viewport — above the mobile tab bar — so the CTA is always reachable without scrolling past the
 * gallery and specs (the inline ProductBuyBox is desktop-only). "Add to cart" morphs into a cart-synced
 * − n + stepper once the product is in the cart, MOQ-aware: first add = min_order, steps of jump_value,
 * capped at max_order; stepping below the minimum removes the line. No cart/commerce logic is duplicated
 * or changed — it only calls useCart(), exactly like the listing-card QuickAdd.
 *
 * Placement: `bottom` clears the BottomNav (h-14 + safe-area) on phones (<sm); from sm up the tab bar is
 * hidden, so the bar drops to the bottom edge and takes the safe-area padding itself. Hidden on lg+.
 */
export function ProductStickyBuy({
  item,
  pack,
  available,
  priceUnavailable,
}: {
  item: Omit<CartItem, 'qty'>;
  pack: { min: number; jump: number; max: number | null };
  available: boolean;
  priceUnavailable: boolean;
}) {
  const { items, add, setQty, isSoldOut } = useCart();
  const qty = items.find((i) => i.id === item.id)?.qty ?? 0;
  const cap = pack.max ?? Number.POSITIVE_INFINITY;
  const canBuy = available && !priceUnavailable;
  const soldOut = (!available || isSoldOut(item.id)) && qty === 0;

  const unit = (q: number) => itemFromCartItem({ id: item.id, name: item.name, price: item.price, qty: q });
  const onAdd = () => { add(item, pack.min); track.addToCart(unit(pack.min)); };
  const inc = () => {
    const next = Math.min(cap, qty + pack.jump);
    if (next > qty) { setQty(item.id, next); track.addToCart(unit(next - qty)); }
  };
  const dec = () => {
    const next = qty - pack.jump;
    if (next < pack.min) { track.removeFromCart(unit(qty)); setQty(item.id, 0); } // below MOQ → remove the line
    else { setQty(item.id, next); track.removeFromCart(unit(pack.jump)); }
  };

  const unitLabel = isPack(pack.min, pack.jump) ? `Min ${pack.min} · ×${pack.jump}` : minimumLabel(pack.min, pack.jump) || 'per piece';

  return (
    <div
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-surface-border bg-surface/95 backdrop-blur sm:bottom-0 sm:pb-[env(safe-area-inset-bottom)] lg:hidden"
      role="region"
      aria-label="Add to cart"
    >
      <div className="container-x flex items-center justify-between gap-3 py-2.5">
        <div className="min-w-0">
          {priceUnavailable ? (
            <span className="text-sm font-semibold text-ink">Price on request</span>
          ) : (
            <>
              <div className="text-lg font-bold leading-tight text-ink">{formatINR(item.price)}</div>
              <div className="text-[11px] leading-tight text-ink-muted">{unitLabel}</div>
            </>
          )}
        </div>

        {soldOut || !canBuy ? (
          <span className="rounded-xl bg-surface-alt px-6 py-3 text-[15px] font-semibold text-ink-muted">
            {!available ? 'Out of stock' : 'Unavailable'}
          </span>
        ) : qty === 0 ? (
          <button
            type="button"
            onClick={onAdd}
            className="h-12 min-w-[9.5rem] rounded-xl bg-brand px-6 text-[15px] font-bold text-white shadow-sm transition hover:bg-brand-700"
          >
            {addLabel(pack.min, pack.jump)}
          </button>
        ) : (
          <div className="inline-flex h-12 items-center rounded-xl bg-brand text-white" aria-label="Quantity in cart">
            <button type="button" onClick={dec} aria-label="Decrease quantity" className="flex h-full w-12 items-center justify-center text-xl leading-none">
              −
            </button>
            <span className="w-10 text-center text-[15px] font-bold tabular-nums">{qty}</span>
            <button type="button" onClick={inc} disabled={qty >= cap} aria-label="Increase quantity" className="flex h-full w-12 items-center justify-center text-xl leading-none disabled:opacity-40">
              +
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
