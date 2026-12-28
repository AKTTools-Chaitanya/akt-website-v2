import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { sharedCart } from '@/lib/shared-cart';
import { listAddresses } from '@/lib/addresses-api';
import { viewCheckout, courierCharges, submitCheckout, dropTransaction, shippingRateParam, toPaise, type CourierOption, type SubmitResult, CheckoutUnavailableError } from '@/lib/checkout-api';
import { resolveIdentity, readIdentity, writeIdentity, clearIdentity, secretMisconfigured, contentsKey } from '@/lib/checkout-identity';
import { courierGoneMessage } from '@/lib/checkout-gate';
import { parse, placeOrderBody } from '@/lib/validate';
import type { PlaceResult } from '@/lib/cart-types';

/**
 * Place order — api-submit-checkout. The ONE order lifecycle, on the shared backend.
 *
 * Duplicate / idempotency: the order identity is the `client_order_ref` that belongs to the BASKET
 * (checkout-identity.ts). A same-basket retry reuses the same ref, so the backend (AKT-APPIDEM)
 * returns the EXISTING order and its ORIGINAL payment session instead of creating a second order.
 * The browser's `idempotency_key` is advisory only — the ref is the real guard.
 *
 * The browser sends a SELECTION, never a price: `total` and `shippingrate` are read back from the
 * server at submit time. Wallet is a yes/no toggle. PAID is never declared here.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

function pickOption(options: CourierOption[], method: string): CourierOption | null {
  const m = options.find((o) => o.id === method);
  if (m) return m;
  const standard = options.filter((o) => o.kind === 'standard').sort((a, b) => a.charge - b.charge);
  return standard[0] ?? options[0] ?? null;
}

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to place your order.' }, { status: 401, headers: NO_STORE });

  // F1: FAIL CLOSED before any backend submit when checkout-identity signing is misconfigured — i.e.
  // no real secret AND not genuine local development (production, staging, an unset NODE_ENV, …).
  // Without a valid secret the identity cannot be persisted, so same-basket idempotency and duplicate
  // protection are lost — creating an order here would mint a fresh client_order_ref on every request
  // (duplicate orders / stacked wallet holds). Reject instead. This gates ONLY order placement;
  // catalog, search, PDP, cart viewing and account pages are untouched.
  if (secretMisconfigured()) {
    return NextResponse.json(
      { ok: false, code: 'checkout_config_error', message: 'Checkout is temporarily unavailable due to a server configuration issue. No order was placed.' },
      { status: 503, headers: NO_STORE },
    );
  }

  const parsed = parse(placeOrderBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;
  const { address_id: addressId, shipping_method: shippingMethod, cart_hash: passedCartHash, use_wallet: useWallet, gst_number: gstNumber, gst_company: gstCompany, billing_address_id: billingAddressId, agent_id: agentId } = parsed.value;

  const deviceId = getOrCreateDeviceId();
  try {
    const [cart, totals, addresses] = await Promise.all([
      sharedCart.get(deviceId, session.token),
      viewCheckout(session.token, deviceId),
      listAddresses(session.token, session.user.id),
    ]);

    // The cart must not have moved since the customer confirmed — re-price, don't place on a stale basket.
    if (passedCartHash && cart.cart_hash && passedCartHash !== cart.cart_hash) {
      return NextResponse.json({ ok: false, code: 'cart_changed', message: 'Your cart changed. Please review the updated total.' }, { status: 409, headers: NO_STORE });
    }
    if (cart.items.length === 0) return NextResponse.json({ ok: false, code: 'cart_empty', message: 'Your cart is empty.' }, { status: 409, headers: NO_STORE });

    const address = addresses.find((a) => String(a.id) === addressId);
    if (!address) return NextResponse.json({ ok: false, code: 'invalid_address', message: 'Select a valid delivery address.' }, { status: 422, headers: NO_STORE });

    // AKT-BILLADDR: a separate billing address is a SAVED address of this customer's, different from
    // the delivery one. Resolved from the token owner's own book (never client-sent strings). Same as
    // delivery (or an unknown id) sends nothing — the server keeps the _ship columns NULL, exactly as
    // before. Billing is invoice-only and never enters the courier quote or the order identity.
    const billingAddr = billingAddressId && billingAddressId !== addressId ? addresses.find((a) => String(a.id) === billingAddressId) : undefined;
    const billing = billingAddr
      ? { name: billingAddr.name, line1: billingAddr.address1, line2: billingAddr.address2 || undefined, city: billingAddr.city, state: billingAddr.state, pincode: billingAddr.pincode }
      : null;

    const options = await courierCharges({ weightKg: totals.weightKg, pincode: address.pincode, address: address.address1, phone: session.user.phone || '' });
    const option = pickOption(options, shippingMethod);
    if (!option) return NextResponse.json({ ok: false, code: 'no_delivery', message: 'We could not find a delivery option for this address.' }, { status: 409, headers: NO_STORE });
    // AKT-COURIERGONE (owner, 28 Dec 2026: "customer asked to choose a courier again"): never switch the customer
    // to another courier and price. Refused BEFORE anything is created, and before an earlier unpaid order is
    // retired below, so that order, its payment session and its wallet hold stay as they are. A resume with its
    // courier still offered never gets here. ('standard' is the page's "nothing chosen" filler, not a courier.)
    if (option.id !== shippingMethod && shippingMethod !== 'standard') {
      return NextResponse.json({ ok: false, code: 'courier_unavailable', message: courierGoneMessage(shippingMethod) }, { status: 409, headers: NO_STORE });
    }
    if (totals.minimumOrder && !totals.minimumOrder.met) {
      return NextResponse.json({ ok: false, code: 'below_mov', message: 'Your cart is below the minimum order value.' }, { status: 409, headers: NO_STORE });
    }

    const grand = Math.round(totals.grandTotal + option.charge);
    const uid = String(session.user.id);
    const input = {
      lines: cart.items.map((l) => ({ pid: l.pid, qty: l.qty })),
      addressId, shippingId: option.id, useWallet, couponId: totals.coupon?.id ?? null, serverGrandTotal: totals.grandTotal,
    };
    // F5 / AKT-WRESUME: match on the stored wallet selection (bound to this user); mint with the live toggle.
    // Capture the OUTGOING identity BEFORE resolve (resolveIdentity does not overwrite the cookie — only
    // writeIdentity below does), so a mint can retire the order it is leaving behind (AKT-BASKETTERM).
    const outgoing = readIdentity(uid);
    const { identity, sameBasket } = resolveIdentity(input, uid);

    // D2 / AKT-BASKETTERM (New-App parity: features/checkout/CheckoutContext.tsx). A fresh ref was minted
    // (the basket changed — items, coupon, delivery or the server total drifted), so this submit creates
    // a NEW order the backend's per-ref idempotency (AKT-APPIDEM) cannot collapse onto the old one. If the
    // OUTGOING order is still non-terminal it may hold wallet money + a coupon reservation that would
    // otherwise be orphaned until the ≤15-min sweeper — a stacked second hold. Ask the backend to
    // reconcile it FIRST. RECONCILE asserts nothing: the backend releases the hold ONLY on its own
    // independent re-read that no attempt could still settle, so a still-settleable order stays ACTIVE and
    // a late SUCCESS is never lost. Best-effort and non-blocking — dropTransaction swallows every fault
    // into a safe `unreachable` result, matching the New App's safe default (preserve the old order when
    // the backend will not confirm it terminal). A terminal outgoing order was already reconciled when it
    // was flagged (payment/status or dropped route), so it is skipped here.
    if (!sameBasket && outgoing?.orderId && outgoing.terminal !== true) {
      await dropTransaction(session.token, outgoing.orderId, 'RECONCILE');
    }
    // Pre-submit ESTIMATE — used only as a fallback if the backend returns no authoritative amount.
    const committed = sameBasket && typeof identity.walletAmount === 'number' && identity.walletAmount > 0 ? Math.min(identity.walletAmount, grand) : null;
    const estApplied = committed ?? (useWallet ? Math.min(totals.walletBalance, grand) : 0);
    const estPayable = Math.max(0, grand - estApplied);

    const args = {
      userId: uid,                         // the token owner's OWN id — never browser-chosen
      email: session.user.email,
      deviceId,
      addressId,
      serverGrandTotal: totals.grandTotal, // the server's figure, not the browser's
      shippingRate: shippingRateParam(option),
      useWallet,
      clientOrderRef: identity.ref,
      couponName: totals.coupon?.code ?? null,
      usedCouponId: totals.coupon?.id ?? null,
      gstCompany: gstCompany ?? null,
      gstNumber: gstNumber ?? null,
      agentId: agentId ?? null,
      billing,
    };

    let result: SubmitResult = await submitCheckout(session.token, args);
    // replace-allowed: the backend PROVED the prior order on this ref unpaid and will accept a
    // replacement on the SAME ref. Resubmit exactly once (never mint a second ref here).
    if (result.recovery === 'replace-allowed') {
      result = await submitCheckout(session.token, args);
    }
    // reconcile-required: an earlier attempt may hold money; a human must look. Do NOT auto-retry,
    // do NOT place a second order. This is the money-safety stop.
    if (result.recovery === 'reconcile-required') {
      return NextResponse.json({ ok: false, code: 'reconcile_required', message: result.message || 'A previous payment needs review before you can reorder.' }, { status: 409, headers: NO_STORE });
    }

    // F4 / AKT-CFAMT: the AUTHORITATIVE amount is the backend's `order_amount` EXACTLY — the RAW
    // value, nullable, NEVER clamped, estimated or fabricated (parity with the New App adapter's
    // `orderAmount: cf.order_amount : null`). Any clamp lives ONLY on the SEPARATE display payable,
    // which may fall back to a server-derived estimate for the UI and is never the authoritative field.
    const serverAmount = result.orderAmount;                                                          // authoritative: RAW backend order_amount (number | null)
    const displayPayable = serverAmount !== null ? Math.min(serverAmount, grand) : estPayable;        // display-only — the clamp lives HERE
    const committedWallet = Math.max(0, grand - displayPayable);                                      // display-restore allocation (AKT-CMTAMT)

    if (result.alreadyPaid) {
      // A paid basket must not keep its ref (re-adding the items would rebuild the key and the server
      // would answer "already paid" for an order the customer never re-placed).
      clearIdentity();
      const paid: PlaceResult = { order_id: result.orderId, status: 'PAID', payable: { amount_paise: toPaise(displayPayable), currency: 'INR' }, payment: { provider: 'cashfree', session_id: null, pending: false } };
      return NextResponse.json({ ok: true, data: paid }, { headers: NO_STORE });
    }

    // Persist the identity so a return/resume reuses THIS order and its committed allocation — and so
    // the payment-status route can gate ownership. F2: the payment_session_id is NOT persisted. F7:
    // bound to this user with a signed expiry. F4: `orderAmount` is the SERVER's figure, stored ONLY
    // when the backend returned a valid one (never an estimate), so a future amount-moved guard keyed
    // on `orderAmount !== undefined` stays inert instead of comparing against a fabricated number.
    // `walletAmount` is the display-restore allocation, kept separate from the authoritative amount.
    writeIdentity({
      key: identity.key,
      ref: identity.ref,
      orderId: result.orderId,
      wallet: useWallet,
      walletAmount: committedWallet,
      // AKT-SELRESTORE: the RAW selection this order was placed with, so a remounted Checkout can
      // re-present the SAME basket on return from the Cashfree redirect (address + courier + wallet),
      // keeping the basketKey matched and the committed wallet applied — the state the New App keeps
      // in memory. Record-only; never enters the hashed key, changes no amount/order/hold.
      addressId,
      shippingId: option.id,
      // AKT-WALLETHOLD: the contents fingerprint (lines + coupon + price), so a resumed checkout can
      // re-display this order's HELD wallet even if the delivery selection re-resolves differently on
      // return. Record-only — never minting, never an amount.
      contentsKey: contentsKey(input),
      ...(serverAmount !== null ? { orderAmount: serverAmount } : {}), // omitted (= unavailable) when the backend gave none
      // AKT-GSTCALLER: record-only, re-shown on resume (the New App records gst/billing on its identity).
      // GST and the caller change neither what is ordered nor its price, so they never enter the hashed
      // key and change no amount/order/hold — stored exactly like addressId/shippingId above.
      ...(gstCompany ? { gstCompany } : {}),
      ...(gstNumber ? { gstNumber } : {}),
      ...(agentId ? { agentId } : {}),
      // AKT-BILLRESTORE (DEFECT B): the separate billing/second address, stored ONLY when a genuine one
      // was submitted (billingAddr is defined → billingAddressId is set and differs from delivery). Record-
      // only, never in the hashed key, changes no amount/order/hold — stored exactly like addressId above.
      ...(billingAddr ? { billingAddressId } : {}),
    }, uid);

    const data: PlaceResult = {
      order_id: result.orderId,
      status: 'ACTIVE',
      payable: { amount_paise: toPaise(displayPayable), currency: 'INR' },
      // The session id is RETURNED to the browser (it needs it to open the SDK in Group 2) but is
      // NOT persisted anywhere (F2). The Cashfree verdict leg itself is deferred to Group 2.
      payment: { provider: 'cashfree', session_id: result.paymentSessionId, pending: true },
    };
    return NextResponse.json({ ok: true, data }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'checkout_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[checkout/place]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'checkout_unavailable', message: 'We could not place your order just now. Please try again.' }, { status: 502, headers: NO_STORE });
  }
}
