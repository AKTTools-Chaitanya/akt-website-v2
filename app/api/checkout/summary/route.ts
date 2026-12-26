import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { sharedCart } from '@/lib/shared-cart';
import { listAddresses } from '@/lib/addresses-api';
import { viewCheckout, courierCharges, toPaise, type CourierOption, CheckoutUnavailableError } from '@/lib/checkout-api';
import { resolveIdentity, readIdentity, contentsKey } from '@/lib/checkout-identity';
import type { CheckoutSummary, UnavailableLine } from '@/lib/cart-types';

/**
 * Checkout summary — the shared commerce leg. Composes:
 *   - items  : sharedCart.get()     (the already-proven cart→CartLine mapping, in paise)
 *   - totals : api-view-checkout     (the SERVER's authoritative money — coupon, GST, wallet balance, MOV)
 *   - shipping: api-show-courier-charges (the selected delivery option)
 * The browser never computes an authoritative amount. Wallet allocation on a RESUMED order is
 * restored from the stored identity (AKT-CMTAMT), never from the hold-unaware settled balance.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

/** Pick the option the customer chose, else the cheapest standard, else the first, else null. */
function pickOption(options: CourierOption[], method: string | null): CourierOption | null {
  if (options.length === 0) return null;
  if (method) { const m = options.find((o) => o.id === method); if (m) return m; }
  const standard = options.filter((o) => o.kind === 'standard').sort((a, b) => a.charge - b.charge);
  return standard[0] ?? options[0];
}

export async function GET(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to continue.' }, { status: 401, headers: NO_STORE });

  const q = req.nextUrl.searchParams;
  const addressId = (q.get('address_id') ?? '').trim();
  const useWallet = q.get('use_wallet') === '1';
  const gstNumber = (q.get('gst_number') ?? '').trim().toUpperCase();
  const gstCompany = (q.get('gst_company') ?? '').trim();
  const shippingMethod = q.get('shipping_method');
  const passedCartHash = (q.get('cart_hash') ?? '').trim();

  const deviceId = getOrCreateDeviceId();

  try {
    const [cart, totals, addresses] = await Promise.all([
      sharedCart.get(deviceId, session.token),
      viewCheckout(session.token, deviceId),
      listAddresses(session.token, session.user.id),
    ]);

    const address = addressId ? (addresses.find((a) => String(a.id) === addressId) ?? null) : null;

    // Delivery options need a pincode + the account phone; only fetch when we have a delivery address.
    let options: CourierOption[] = [];
    if (address && address.pincode) {
      options = await courierCharges({
        weightKg: totals.weightKg,
        pincode: address.pincode,
        address: address.address1,
        phone: session.user.phone || '',
      });
    }
    const option = pickOption(options, shippingMethod);
    const shipCharge = option?.charge ?? 0;

    // Money, all from the server's own figures. Grand is rounded ONCE over (grand + shipping),
    // matching Product.php's order_value rounding (AKT-CFAMT).
    const grand = Math.round(totals.grandTotal + shipCharge);

    // Wallet restoration: a resumed same-basket order prices from its STORED allocation (AKT-CMTAMT).
    // F5 / AKT-WRESUME: matching uses the stored wallet selection (bound to this user), so a resumed
    // wallet order is not invalidated just because the live toggle reads differently.
    const uid = String(session.user.id);
    const lineKey = cart.items.map((l) => ({ pid: l.pid, qty: l.qty }));
    const { identity, sameBasket } = resolveIdentity({
      lines: lineKey,
      addressId, shippingId: option?.id ?? null, useWallet, couponId: totals.coupon?.id ?? null, serverGrandTotal: totals.grandTotal,
    }, uid);
    // AKT-WALLETHOLD — restore the HELD committed wallet on resume from the ORDER'S CONTENTS, not the
    // delivery selection. The wallet is held against the order on the backend regardless of which
    // address/courier is shown; across the UPI round-trip the page reloads and re-resolves the courier
    // (pincode/tier-dependent) and may re-select a different address, so keying the wallet restore on the
    // FULL basket (address + courier) dropped the held wallet from view — the reported "wallet not
    // restored" defect, reproduced on the live build. The full-basket match still applies; this ADDS a
    // contents-level match (lines + coupon + price) so the delivery selection can never drop the wallet.
    // The stored identity is the sole source of the held allocation; order minting/idempotency is
    // UNCHANGED (the place route still keys on the full basket). Changes no hold, order or amount.
    const stored = readIdentity(uid);
    const resumeHold = !!stored?.orderId && stored.terminal !== true
      && typeof stored.walletAmount === 'number' && stored.walletAmount > 0
      && typeof stored.contentsKey === 'string'
      && stored.contentsKey === contentsKey({ lines: lineKey, couponId: totals.coupon?.id ?? null, serverGrandTotal: totals.grandTotal });
    const fullMatch = sameBasket && !!identity.orderId && typeof identity.walletAmount === 'number' && identity.walletAmount > 0;
    const committed = (fullMatch || resumeHold) && typeof stored?.walletAmount === 'number' && stored.walletAmount > 0
      ? Math.min(stored.walletAmount, grand)
      : null;
    const walletApplied = committed ?? (useWallet ? Math.min(totals.walletBalance, grand) : 0);
    const payable = Math.max(0, grand - walletApplied);
    // AKT-H2UI (New-App wallet-hold UX): `committed` is wallet money HELD against an outstanding,
    // non-terminal order (a resumed same-basket checkout). Surfaced distinctly as `held_paise` so the
    // UI can say "held, safe" instead of a bare "₹0 available" when the live balance reads 0 BECAUSE it
    // is held. The backend remains the sole authority on the HOLD/SETTLED/RELEASED lifecycle; this only
    // describes the current hold, it never creates or releases one.
    const outstanding = committed !== null;
    const held = committed ?? 0;
    // AKT-ONESCREEN — a resumable, same-basket outstanding order exists: the live basket still matches the
    // order that was placed (resolveIdentity returns sameBasket=false for a terminal identity, so this is
    // inherently non-terminal). This is the GENERAL resume signal the one-screen Checkout keys its
    // "Previous payment is pending" note + "Continue payment" label on — unlike `wallet.outstanding`,
    // which is wallet-specific (a HELD allocation) and false for a non-wallet order. Record-only; the
    // place route still owns minting/idempotency and prices nothing here.
    const resumable = sameBasket && !!identity.orderId;

    // AKT-RESVVIEW: name an unavailable item HERE, not only at Place Order. api-get-cart judges stock
    // on PHYSICAL qty; api-view-checkout judges on AVAILABILITY (physical minus live reservations) —
    // the very read api-submit-checkout reserves against. A line whose last unit is held by another
    // order reads "in stock" in get-cart yet is refused at submit; view-checkout flags it. Union both
    // (dedupe by pid, view-checkout's reservation-aware line wins) so the checkout banner names it and
    // `ready` goes false, blocking Pay before the customer hits the dead-end Place-Order rejection.
    const byPid = new Map<number, UnavailableLine>();
    for (const u of cart.unavailable) byPid.set(u.pid, u);
    for (const u of totals.unavailable ?? []) byPid.set(u.pid, u);
    const unavailable = [...byPid.values()];

    const reasons: string[] = [];
    if (!address) reasons.push('no_address');
    if (cart.items.length === 0) reasons.push('cart_empty');
    if (unavailable.length > 0 || cart.items.some((l) => !l.in_stock)) reasons.push('out_of_stock');
    if (totals.minimumOrder && !totals.minimumOrder.met) reasons.push('below_mov');
    // A coupon the backend dropped (expired / below its own min_order) stays reserved on the cart, so
    // the place route rejects with "Remove the coupon …". Block Pay here with a reason the customer can
    // act on, rather than letting them hit that dead-end — the Coupons card surfaces a REMOVE for it.
    if (totals.couponDropped) reasons.push('coupon_invalid');
    if (address && options.length === 0) reasons.push('no_delivery');
    const gstValid = gstNumber.length === 0 || GSTIN.test(gstNumber);
    if (gstNumber.length > 0 && !gstValid) reasons.push('gst_invalid');

    const summary: CheckoutSummary = {
      changed: passedCartHash !== '' && cart.cart_hash !== '' && passedCartHash !== cart.cart_hash,
      ready: reasons.length === 0,
      reasons,
      resumable,
      cart_hash: cart.cart_hash,
      items: cart.items,
      unavailable,
      coupon: totals.coupon || totals.couponDropped
        ? { code: totals.coupon?.code ?? totals.droppedCoupon?.code ?? null, discount_paise: toPaise(totals.coupon?.amount ?? 0), invalidated: totals.couponDropped !== null }
        : undefined,
      address,
      shipping: option ? { id: option.id, name: option.courier, rate_paise: toPaise(option.charge), eta: option.eta } : null,
      shipping_options: options.map((o) => ({ id: o.id, name: o.courier, rate_paise: toPaise(o.charge), eta: o.eta })),
      gst: { company: gstCompany, number: gstNumber, valid: gstValid },
      wallet: {
        available_paise: toPaise(totals.walletBalance),
        enabled: useWallet || committed !== null,
        applied_paise: toPaise(walletApplied),
        online_paise: toPaise(payable),
        combined_enabled: walletApplied > 0 && walletApplied < grand,
        held_paise: toPaise(held),
        outstanding,
      },
      mov: totals.minimumOrder
        ? { required_paise: toPaise(totals.minimumOrder.value), met: totals.minimumOrder.met, shortfall_paise: toPaise(totals.minimumOrder.shortfall) }
        : { required_paise: 0, met: true, shortfall_paise: 0 },
      totals: {
        subtotal_paise: toPaise(totals.itemsTotal),
        discount_paise: toPaise(totals.coupon?.amount ?? 0),
        shipping_paise: toPaise(shipCharge),
        tax_paise: toPaise(totals.gst),
        grand_paise: toPaise(grand),
      },
      display: { subtotal: totals.itemsTotal, discount: totals.coupon?.amount ?? 0, shipping: shipCharge, tax: totals.gst, grand },
    };
    return NextResponse.json({ ok: true, data: summary }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) {
      return NextResponse.json({ ok: false, code: 'checkout_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    }
    console.error('[checkout/summary]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'checkout_unavailable', message: 'Checkout is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
