'use client';

import { useState, type ReactNode } from 'react';
import { useCart, type CartItem } from '@/lib/cart';
import { ProductBuyBox } from '@/components/ProductBuyBox';
import { DeliveryCheck } from '@/components/DeliveryCheck';

/**
 * Everything needed to decide and buy, together: stock, delivery check, quantity, Add to cart, then the delivery,
 * returns and payment lines (`children`). One card on a computer. On a phone the quantity and Add to cart are in
 * the fixed bar at the bottom (ProductStickyBuy), so they are not repeated here.
 */
export function ProductBuyArea({
  stock, weightKg, children, ...buy
}: {
  item: Omit<CartItem, 'qty'>;
  pack: { min: number; jump: number; max: number | null };
  available: boolean;
  priceUnavailable: boolean;
  stock: ReactNode;
  weightKg: number;
  children: ReactNode;
}) {
  const { items } = useCart();
  const [chosen, setChosen] = useState(buy.pack.min);
  const qty = Math.max(chosen, items.find((i) => i.id === buy.item.id)?.qty ?? 0);
  const card = 'rounded-2xl border border-surface-border bg-surface p-4';
  // data-flat-desktop: no card shadow and no snow on these two inside the one card (styles/cards.css, snow.css)
  const inCard = 'lg:rounded-none lg:border-0 lg:p-0';
  return (
    <div className="flex flex-col gap-4 lg:gap-3.5 lg:rounded-2xl lg:border lg:border-surface-border lg:bg-surface lg:p-[18px] lg:shadow-hover">
      <div className="lg:order-2">{stock}</div>
      <div data-flat-desktop className={`${card} pb-2 ${inCard} lg:order-1`}>
        {/* A product without a weight counts as 0.5 kg, as on the old site */}
        <DeliveryCheck weightKg={(weightKg > 0 ? weightKg : 0.5) * qty} />
      </div>
      <div className="hidden lg:order-3 lg:block"><ProductBuyBox {...buy} onQty={setChosen} /></div>
      <div data-flat-desktop className={`${card} ${inCard} lg:order-4 lg:border-t lg:pt-3.5`}>{children}</div>
    </div>
  );
}
