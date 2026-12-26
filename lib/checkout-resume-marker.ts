/**
 * AKT-UPIRETURN — "payment excursion in progress" marker (per browser tab).
 *
 * The web checkout launches Cashfree, which on mobile deep-links OUT to the UPI app. Some mobile
 * browsers RELOAD the checkout tab on return, discarding the page and its in-page Back guard, so the
 * browser's Back then lands the customer on /cart instead of the checkout they left. This marker lets
 * /cart recognise that landing as a return from an interrupted payment and forward the customer back to
 * the resumable checkout — see `shouldForwardCartToCheckout`.
 *
 * It lives in `sessionStorage`, so it SURVIVES the tab reload (the remount case) but is scoped to this
 * tab and never leaks to other tabs, devices, or the server. It is set when the payment overlay opens,
 * cleared the moment the cart forward fires (so the forward happens at most once per excursion — an
 * ordinary later Cart visit is never redirected), and self-expires by TTL so a stale marker from an
 * abandoned attempt cannot forward indefinitely. It holds NO money, no order id, nothing secret — only
 * a timestamp. The authoritative "is there a resumable order" check stays server-side
 * (/api/checkout/outstanding), which already excludes terminal/paid orders.
 */
const KEY = 'akt_resume_checkout';
const TTL_MS = 15 * 60 * 1000; // 15 min — long enough for a UPI round trip, short enough to go stale

export function markPaymentInFlight(now: number = Date.now()): void {
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    /* storage blocked (private mode / disabled) — the marker is best-effort; the forward just won't fire */
  }
}

export function clearPaymentInFlight(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/**
 * True when a payment excursion was marked in this tab within the TTL. A marker older than the TTL (or
 * a corrupt/future value) is treated as absent AND removed, so it cannot trigger a forward later.
 */
export function paymentInFlightRecently(now: number = Date.now()): boolean {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return false;
    const t = Number(raw);
    if (!Number.isFinite(t) || t > now || now - t > TTL_MS) {
      sessionStorage.removeItem(KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
