'use client';

import { useEffect, useState } from 'react';
import { useCart, type CartItem } from '@/lib/cart';
import { track } from '@/lib/gtm';
import { itemFromCartItem } from '@/lib/analytics';
import { addLabel } from '@/lib/pack-label';

/**
 * PDP buy box — MOQ-aware quantity stepper + Add to cart, wired to the EXISTING website cart
 * (`useCart().add`). No cart/commerce logic is duplicated or changed here: it only calls the cart.
 * Quantity respects `min_order` / `jump_value` / `max_order` (first add = min, steps of jump, capped
 * at max). Out-of-stock or price-unavailable disables purchase. Wishlist links to the existing page
 * (the website has no add-to-wishlist API yet — see report).
 */
export function ProductBuyBox({
  item,
  pack,
  available,
  priceUnavailable,
  onQty,
}: {
  item: Omit<CartItem, 'qty'>;
  pack: { min: number; jump: number; max: number | null };
  available: boolean;
  priceUnavailable: boolean;
  /** Told the chosen quantity (the delivery check needs the weight). */
  onQty?: (qty: number) => void;
}) {
  const { add } = useCart();
  const [qty, setQty] = useState(pack.min);
  const [added, setAdded] = useState(false);
  const cap = pack.max ?? Number.POSITIVE_INFINITY;
  const canBuy = available && !priceUnavailable;

  useEffect(() => onQty?.(qty), [qty, onQty]);

  const dec = () => setQty((q) => Math.max(pack.min, q - pack.jump));
  const inc = () => setQty((q) => Math.min(cap, q + pack.jump));
  const onAdd = () => {
    add(item, qty);
    track.addToCart(itemFromCartItem({ id: item.id, name: item.name, price: item.price, qty }));
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  };

  const moqNote = [
    pack.min > 1 ? `Minimum order ${pack.min}` : '',
    pack.jump > 1 ? `in multiples of ${pack.jump}` : '',
    pack.max ? `max ${pack.max}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div>
      <div className="flex flex-col gap-3.5">
        <div className="flex h-12 items-center justify-between rounded-xl border border-[#D5CDC7]" role="group" aria-label="Quantity">
          <button
            type="button"
            onClick={dec}
            disabled={!canBuy || qty <= pack.min}
            aria-label="Decrease quantity"
            className="flex h-full w-12 items-center justify-center text-lg leading-none text-ink transition hover:bg-surface-alt disabled:opacity-40"
          >
            −
          </button>
          <span className="w-10 text-center text-[15px] font-semibold tabular-nums">{qty}</span>
          <button
            type="button"
            onClick={inc}
            disabled={!canBuy || qty >= cap}
            aria-label="Increase quantity"
            className="flex h-full w-12 items-center justify-center text-lg leading-none text-ink transition hover:bg-surface-alt disabled:opacity-40"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={onAdd}
          disabled={!canBuy}
          className="h-12 w-full rounded-xl bg-brand px-4 text-[15px] font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {!available ? 'Out of stock' : priceUnavailable ? 'Price unavailable' : added ? 'Added to cart ✓' : addLabel(pack.min, pack.jump, qty)}
        </button>
      </div>
      {moqNote && <p className="mt-2 text-xs text-ink-muted">{moqNote}</p>}
    </div>
  );
}
