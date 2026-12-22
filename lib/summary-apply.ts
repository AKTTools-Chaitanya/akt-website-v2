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
}): boolean {
  const { reqId, latestReqId, requestedAddressId, responseAddressId } = args;
  // 1. Sequencing: a newer pricing request has been issued — this response is stale, drop it.
  if (reqId !== latestReqId) return false;
  // 2. Basket-identity echo: the server echoes the address it actually priced. If it priced a different
  //    address than we asked for, the response does not describe our current basket — refuse it, so its
  //    committed-wallet allocation (if any) is never shown against the wrong basket. A null on either
  //    side (no address requested yet, or a since-deleted address the server returned as null) is not a
  //    mismatch — the server's own `no_address` reason and the live reprice cover that path.
  if (
    requestedAddressId != null &&
    responseAddressId != null &&
    String(responseAddressId) !== String(requestedAddressId)
  ) {
    return false;
  }
  return true;
}

/**
 * AKT-UPIRETURN — the cart → checkout remount-recovery decision. Pure + total.
 *
 * A mobile browser may fully RELOAD the tab when it returns from the external UPI/Cashfree app, which
 * throws away the checkout page (and its in-page history Back guard), so the browser's Back lands the
 * customer on /cart instead of the checkout they left. When that happens AND there is still a resumable,
 * non-terminal outstanding order, the cart forwards them back to the resumable checkout — the New App
 * never leaves its Review screen across the round trip.
 *
 * BOTH conditions are required, so an ORDINARY cart visit is never redirected:
 *   - `returningFromPayment`: a payment excursion was in progress in THIS tab (the resume marker, set
 *     when the payment overlay opened and cleared once the forward fires). Absent it, the customer did
 *     not just come back from a payment, so a stale resumable order alone must not hijack the cart.
 *   - `hasResumableOrder`: /api/checkout/outstanding returned a non-terminal order to resume.
 * The forward only NAVIGATES; it creates no order and starts no payment attempt (the checkout resumes
 * the existing order through the normal restore path).
 */
export function shouldForwardCartToCheckout(args: {
  returningFromPayment: boolean;
  hasResumableOrder: boolean;
}): boolean {
  return args.returningFromPayment && args.hasResumableOrder;
}
