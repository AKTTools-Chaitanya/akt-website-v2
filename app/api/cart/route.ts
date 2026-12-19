import { NextResponse } from 'next/server';
import { sharedCart, CartUnavailableError } from '@/lib/shared-cart';
import { getOrCreateDeviceId } from '@/lib/device';
import { validatedSession } from '@/lib/session';
import { viewCheckout, CheckoutUnavailableError } from '@/lib/checkout-api';

/** Personalised — never cached or prerendered, never in a shared cache. */
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function fail(e: unknown) {
  const code = e instanceof CartUnavailableError ? 'cart_unavailable' : 'error';
  return NextResponse.json({ ok: false, code, message: 'Your cart is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
}

/**
 * GET /api/cart → the shared New-App cart.
 *
 * When a valid session cookie is present we forward the RAW token so the backend returns the
 * ACCOUNT cart (email-keyed, with the guest cart already merged at login); otherwise we read the
 * guest device cart by device_id. The session is VALIDATED here (api-get-profile): a stale cookie
 * is cleared and reported as logged-out — never silently shown as a guest "success".
 */
export async function GET() {
  const deviceId = getOrCreateDeviceId();
  const session = await validatedSession(); // null when guest or when a stale cookie was cleared
  try {
    const data = await sharedCart.get(deviceId, session?.token);
    await flagReserved(data, deviceId, session?.token);
    return NextResponse.json(
      { ok: true, data, logged_in: Boolean(session), user: session?.user ?? null },
      { status: 200, headers: NO_STORE },
    );
  } catch (e) {
    return fail(e);
  }
}

type CartData = Awaited<ReturnType<typeof sharedCart.get>>;

/**
 * AKT-RESVVIEW — flag reservation-blocked lines on the CART, not just at Place Order.
 *
 * api-get-cart judges stock on PHYSICAL qty, so an item whose last unit is held by another order's
 * live reservation reads "in stock" here. api-submit-checkout, though, gates on AVAILABILITY
 * (akt_reserve_cart, physical minus live holds) and refuses the order — the customer only found out
 * at Place Order, then had to return to the cart to remove it. api-view-checkout already judges on
 * that same availability and names the blocked lines. We read it (logged-in, non-empty cart only —
 * reservations are per-order) and mark the matching cart lines out of stock IN PLACE, so the cart
 * page and the quick cart show the item as unavailable with its Remove control, and the totals stay
 * exactly what the backend computed (the reserved line is still physically qty>0, so getMobileApp-
 * CartPrices keeps it in the total until it is removed — we never recompute money here).
 *
 * A view-checkout hiccup must NEVER break the cart: on CheckoutUnavailableError we leave the
 * physical-stock view untouched.
 */
async function flagReserved(data: CartData, deviceId: string, token?: string): Promise<void> {
  if (!token || data.items.length === 0) return;
  try {
    const totals = await viewCheckout(token, deviceId);
    if (totals.unavailable.length === 0) return;
    const blocked = new Map(totals.unavailable.map((u) => [u.pid, u] as const));
    data.items = data.items.map((l) =>
      blocked.has(l.pid) ? { ...l, in_stock: false, available: 0, low_stock: false } : l,
    );
  } catch (e) {
    // The cart already loaded from api-get-cart; a view-checkout failure (CheckoutUnavailableError or
    // any transport error) must never blank the cart — fall back to the physical-stock view.
    if (!(e instanceof CheckoutUnavailableError)) console.error('[cart] flagReserved', e instanceof Error ? e.message : e);
  }
}
