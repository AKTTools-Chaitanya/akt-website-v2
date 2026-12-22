/**
 * AKT-UPIRETURN — pricing-response application guard for the checkout summary.
 *
 * On a resume from the UPI round-trip, several `/api/checkout/summary` calls can be in flight at once:
 * the on-entry restore sets the address, the cart then settles its `cart_hash`, and the visibility
 * recheck fires when the tab regains focus on return. They all target the same `setSummary`. Without a
 * guard an EARLIER, default-basket response can resolve AFTER a later, basket-matched one and overwrite
 * it — which silently drops the committed wallet (the server only returns the committed/`outstanding`
 * allocation when the request's basket identity matches the outstanding order; a stale response carries
 * the wrong one). That race is timing-dependent, so the wallet only "sometimes" survives the round trip.
 *
 * This decides whether a given response may be applied. It changes NO money: the server stays the sole
 * authority for the wallet/coupon/pricing figures. It only refuses to display a response that a newer
 * request has superseded, or one that was priced for a DIFFERENT delivery address than the one this
 * request asked for (so a committed-wallet allocation can never be shown against another basket).
 */
export function shouldApplySummary(args: {
  /** the monotonic id stamped on THIS request */
  reqId: number;
  /** the latest request id issued so far (a newer request supersedes this one) */
  latestReqId: number;
  /** the address_id this request asked the server to price */
  requestedAddressId: number | string | null;
  /** the address id the server echoed in the response it priced (summary.address?.id) */
  responseAddressId: number | string | null | undefined;
  /** the shipping_method (courier id) this request asked the server to price, or null if none sent */
  requestedShippingId?: string | null;
  /** the courier id the server echoed in the response it priced (summary.shipping?.id) */
  responseShippingId?: string | null | undefined;
}): boolean {
  const { reqId, latestReqId, requestedAddressId, responseAddressId, requestedShippingId, responseShippingId } = args;
  // 1. Sequencing: a newer pricing request has been issued — this response is stale, drop it.
  if (reqId !== latestReqId) return false;
  // 2. Basket-identity echo (address): the server echoes the address it actually priced. If it priced a
  //    different address than we asked for, the response does not describe our current basket — refuse it,
  //    so its committed-wallet allocation (if any) is never shown against the wrong basket. A null on
  //    either side (no address requested yet, or a since-deleted address the server returned as null) is
  //    not a mismatch — the server's own `no_address` reason and the live reprice cover that path.
  if (
    requestedAddressId != null &&
    responseAddressId != null &&
    String(responseAddressId) !== String(requestedAddressId)
  ) {
    return false;
  }
  // 3. Basket-identity echo (courier) — AKT-UPIRETURN2. The outstanding order's committed-wallet match
  //    (sameBasket) is keyed on the courier too, so a response priced for a DIFFERENT courier than the
  //    one this request asked for does not describe our restored basket — refuse it, so a committed
  //    allocation tied to the restored courier is never dropped by, or shown against, another courier's
  //    pricing. A null on either side (no courier sent yet, or the server's default pick before the
  //    customer chooses) is not a mismatch: the checkout's deterministic restore gate (`restoreReady`)
  //    guarantees a RESUME never prices before its courier is restored, while a fresh checkout
  //    legitimately prices the server default until the customer picks a courier.
  if (
    requestedShippingId != null &&
    responseShippingId != null &&
    String(responseShippingId) !== String(requestedShippingId)
  ) {
    return false;
  }
  return true;
}

/**
 * AKT-UPIRETURN — the cart → checkout remount-recovery decision. Pure + total.
 *
 * A mobile browser may fully RELOAD the checkout tab — or land the Cashfree/UPI return in a freshly
 * recreated or different tab — when it returns from the external UPI app. That throws away the checkout
 * page (and its in-page history Back guard), so the browser's Back lands the customer on /cart instead
 * of the checkout they left. When there is still a resumable, non-terminal outstanding order, the cart
 * forwards them back to the resumable checkout so they never lose the order they were paying for — the
 * New App never leaves its Review screen across the round trip.
 *
 * AKT-UPIRETURN-FWD (physical-device fix): the forward keys on `hasResumableOrder` ALONE and must NOT
 * depend on a per-tab sessionStorage "returning from payment" marker. That marker is scoped to the tab
 * and is LOST exactly when the return reloads/recreates the tab — the very case this recovery exists
 * for — so requiring it stranded the customer on /cart (reproduced on a physical Android device). The
 * authoritative, reload-proof signal is the server's own `/api/checkout/outstanding`, which already
 * excludes terminal/paid orders; an ORDINARY cart visit (no outstanding order) is therefore never
 * redirected (point 6). The forward only NAVIGATES — it creates no order and starts no payment attempt
 * (checkout resumes the existing order, with its wallet/coupon/courier, through the normal restore
 * path), and it uses router.replace so /cart is not left on the back stack.
 */
export function shouldForwardCartToCheckout(args: {
  hasResumableOrder: boolean;
}): boolean {
  return args.hasResumableOrder;
}
