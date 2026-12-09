'use client';

import { usePathname } from 'next/navigation';
import { CartCount } from './CartCount';

/**
 * The desktop header's cart affordance — the mini-cart pill that opens the editable CartDrawer.
 *
 * Concept 1 (the approved desktop cart/checkout design) uses a sticky order-summary rail plus
 * dedicated cart navigation (the /cart page): the customer edits the basket on /cart and reviews it
 * read-only on /checkout. So the editable mini-cart drawer is removed from the checkout funnel — a
 * mid-checkout basket edit from a floating drawer would sit beside, and could disagree with, the
 * summary the customer is paying against. This mirrors the mobile FOCUSED chrome (lib/chrome), which
 * already drops the header cart on /checkout; desktop chrome is separate, so it is gated here.
 */
export function HeaderCartSlot() {
  const pathname = usePathname();
  if (pathname === '/checkout' || pathname?.startsWith('/checkout/')) return null;
  return <CartCount />;
}
