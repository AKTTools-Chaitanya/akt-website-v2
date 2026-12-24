'use client';

import { useCart, packOf, stepUp, stepDown, type CartItem } from '@/lib/cart';
import { track } from '@/lib/gtm';
import { itemFromCartItem } from '@/lib/analytics';

/**
 * Compact outlined "Add" that expands into a − qty + stepper (the grocery / quick-commerce
 * pattern). Subtle by default; the stepper suits technicians who buy in multiples. Stays in
 * sync with the cart, so the header total updates live.
 */
export function QuickAdd({ item, disabled }: { item: Omit<CartItem, 'qty'>; disabled?: boolean }) {
  const { items, add, setQty, isSoldOut } = useCart();
  const line = items.find((i) => i.id === item.id);
  const qty = line?.qty ?? 0;
  // Pack arithmetic from the authoritative cart line when present, else the passed listing item.
  const pack = packOf(line ?? item);

  // `disabled` is the 15-min-stale listing index; `isSoldOut` is a refusal the LIVE table just gave.
  // Show the sold-out state and stop inviting a tap — but a live refusal only replaces the control
  // when nothing is in the cart yet; if a line already exists, keep the stepper so the customer can
  // still decrease/remove what they hold (the toast already told them why + was refused).
  if (disabled || (isSoldOut(item.id) && qty === 0)) {
    return <span className="text-[12px] font-medium text-ink-muted">Out of stock</span>;
  }

  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };

  // GA4: a "+" is an add_to_cart; a "−" a remove_from_cart. For a pack the unit moved is the pack
  // step (jump), not 1 — and below the MOQ the "−" removes the whole line. No brand/category on a
  // listing item — omitted, never fabricated.
  const unit = (q: number) => itemFromCartItem({ id: item.id, name: item.name, price: item.price, qty: q });
  const addOne = () => { add(item, pack.min); track.addToCart(unit(pack.min)); };
  const incOne = () => { if (!line) return; const next = stepUp(line); if (next > qty) { setQty(item.id, next); track.addToCart(unit(next - qty)); } };
  const decOne = () => { if (!line) return; const next = stepDown(line); track.removeFromCart(unit(next === 0 ? qty : qty - next)); setQty(item.id, next); };

  // Compact add — a brand "+" chip that expands into a tight − n + stepper (mirrors the New App's
  // compact card control). Narrow by design so the saving line beside it stays readable even in the
  // ~125px cards of the subcategory-rail listing.
  if (qty === 0) {
    return (
      <button
        type="button"
        onClick={stop(addOne)}
        aria-label={`Add ${item.name} to cart`}
        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-brand/50 px-2.5 text-[13px] font-semibold text-brand transition hover:bg-brand hover:text-white"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        <span className="qa-add-label">Add</span>
      </button>
    );
  }

  return (
    <div className="inline-flex h-9 shrink-0 items-center rounded-lg border border-brand/50 text-brand">
      <button
        type="button"
        onClick={stop(decOne)}
        aria-label={pack.min > 1 && qty <= pack.min ? 'Remove' : 'Decrease quantity'}
        className="flex h-full w-7 items-center justify-center text-base leading-none transition hover:bg-brand/[0.06]"
      >
        −
      </button>
      <span className="w-6 text-center text-[13px] font-semibold tabular-nums">{qty}</span>
      <button
        type="button"
        onClick={stop(incOne)}
        aria-label="Increase quantity"
        className="flex h-full w-7 items-center justify-center text-base leading-none transition hover:bg-brand/[0.06]"
      >
        +
      </button>
    </div>
  );
}
