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
  // 2. Basket-identity echo (address): the server echoes the address it actually priced. If it priced a
  //    different address than we asked for, the response does not describe the address we have selected —
  //    refuse it for DISPLAY coherence (the shown address must match the selection). A null on either side
  //    (no address requested yet, or a since-deleted address the server returned as null) is not a
  //    mismatch — the server's own `no_address` reason and the live reprice cover that path.
  if (
    requestedAddressId != null &&
    responseAddressId != null &&
    String(responseAddressId) !== String(requestedAddressId)
  ) {
    return false;
  }
  // NOTE: there is deliberately NO courier echo guard. AKT-WALLETHOLD moved committed-wallet restoration
  // onto the ORDER'S CONTENTS (lines + coupon + price), independent of the courier, so a response the
  // server priced for a courier that re-resolved differently across the UPI round-trip still carries the
  // correct held wallet. Rejecting it on a courier mismatch (the former guard) dropped that wallet from
  // view — the reported defect. Sequencing (guard 1) already prevents a stale response from overwriting a
  // newer one, so the courier echo added nothing but the false drop.
  return true;
}

/**
 * AKT-UPIRETURN — the cart → checkout remount-recovery decision. Pure + total.
 *
 * On return from the Cashfree/UPI excursion a mobile browser may RELOAD the checkout tab, restore it
 * from the back-forward cache, or (rarely) land the return in a different tab — throwing away the
 * checkout page and its in-page history Back guard, so the browser's Back lands the customer on /cart
 * instead of the checkout they left. When that happens AND a resumable, non-terminal order still
 * exists, the cart forwards them back to the resumable checkout so they never lose the order they were
 * paying for (the New App never leaves its Review screen across the round trip).
 *
 * BOTH conditions are required, and that is the whole point:
 *  - `returningFromPayment` — a payment excursion was launched in THIS tab within the TTL
 *    (`paymentInFlightRecently`, a sessionStorage marker SET when the gateway opens). It SURVIVES a
 *    same-tab reload and a bfcache restore (the common return cases — sessionStorage is cleared only
 *    when the tab itself is closed/recreated, NOT on reload), and it is consumed once the forward fires.
 *    Without this gate a DELIBERATE Cart visit while an unpaid order is outstanding is bounced straight
 *    to checkout, so the customer can never open their cart (the reported regression, reproduced on a
 *    physical device). The marker is precisely what tells a return-from-payment apart from a Cart tap.
 *  - `hasResumableOrder` — the server's own `/api/checkout/outstanding` still reports a non-terminal
 *    order to resume. An ORDINARY cart visit with no outstanding order is never redirected either.
 *
 * The one case the marker cannot cover is a genuinely recreated/different tab (sessionStorage is
 * per-tab): there the customer simply sees their cart with a "Proceed to checkout" CTA that resumes the
 * same order — a safe fallback, never a trap. The forward only NAVIGATES (router.replace, so /cart is
 * off the back stack); it creates no order and starts no payment — checkout resumes the existing order,
 * with its wallet/coupon/courier, through the normal restore path.
 */
export function shouldForwardCartToCheckout(args: {
  hasResumableOrder: boolean;
  returningFromPayment: boolean;
}): boolean {
  return args.hasResumableOrder && args.returningFromPayment;
}
