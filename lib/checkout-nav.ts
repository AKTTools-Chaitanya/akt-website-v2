/**
 * AKT-UPIRETURN — keep the customer on the resumable checkout when they press browser Back after
 * returning from an external UPI app.
 *
 * THE PROBLEM. On the web the Cashfree payment flow is in-page state on /checkout (the `pay` overlay),
 * not a route. The customer reached /checkout from /cart, so the browser's previous history entry is
 * /cart. When a UPI payment deep-links out to the UPI app and the customer presses Back to return,
 * the natural next Back press LEAVES /checkout for /cart — abandoning the resumable order and its
 * committed wallet allocation. The New App never does this: its native Checkout screen stays in the
 * navigation stack and the payment returns to the Review screen. (Dismissing the in-page Cashfree
 * modal never leaves /checkout, which is why that scenario already worked.)
 *
 * THE GUARD. While the payment overlay is open, push ONE sentinel history entry. The next Back then
 * pops the sentinel — staying on /checkout — and runs `onBack`, which dismisses the overlay to the
 * resumable checkout form (the in-memory address/courier selection and the committed wallet are intact
 * there, so the customer sees exactly what they left). It is installed when the overlay opens and torn
 * down when it closes, so:
 *   - it consumes exactly ONE Back (one dismissal), then Back behaves normally again (→ /cart);
 *   - it never runs when no payment is in flight, so Back everywhere else is untouched;
 *   - it cannot loop: it adds a single entry and never re-pushes on popstate.
 *
 * Returns a cleanup that removes the listener. SSR / sandboxed-history safe (a no-op where
 * window.history is unavailable — Back is then simply unguarded, i.e. the pre-fix behaviour).
 */
/**
 * AKT-UPIRETURN3 — when to arm the FORM Back-guard (the sentinel that keeps the first Back IN the app,
 * routing to /cart, instead of walking out of the browser to the launching app).
 *
 * Arm it whenever the checkout FORM is showing (no payment overlay open) AND there is a reason to
 * protect Back: either a resumable outstanding order (`hasOutstanding`) OR a recent payment excursion
 * in this tab (`returnedFromPayment`, read from the reload-surviving sessionStorage marker). The marker
 * is the part that closes the gap: on a TERMINAL return the order is no longer resumable
 * (`hasOutstanding` is false), and even on a resumable one `hasOutstanding` only flips true AFTER the
 * async /api/checkout/outstanding read — so keying on it alone leaves the first Back unguarded in both
 * windows, which is exactly the "Back threw me out to WhatsApp/home" defect. The marker is synchronous
 * at mount and survives the UPI reload, so it arms immediately and for terminal returns too.
 *
 * It must NOT arm while the overlay is open — that case has its own guard
 * (`installReturnToCheckoutGuard`), and arming both would double-handle one Back.
 */
export function shouldArmFormBackGuard(args: {
  payOpen: boolean;
  hasOutstanding: boolean;
  returnedFromPayment: boolean;
}): boolean {
  return !args.payOpen && (args.hasOutstanding || args.returnedFromPayment);
}

export function installReturnToCheckoutGuard(onBack: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') {
    return () => {};
  }
  try {
    window.history.pushState({ aktPayOverlay: true }, '');
  } catch {
    /* history blocked (sandbox) — fall through; Back stays unguarded, the pre-fix behaviour. */
  }
  const onPop = () => { onBack(); };
  window.addEventListener('popstate', onPop);
  return () => { window.removeEventListener('popstate', onPop); };
}
