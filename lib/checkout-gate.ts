/**
 * Checkout entry gating (G3 Login Redesign L1 — direct-checkout login).
 *
 * Pure decision logic for what the checkout route shows a SIGNED-OUT or empty-cart customer, extracted
 * from the component so it is unit-tested without a DOM. It does NOT authenticate, redirect or navigate:
 * the checkout route is a global overlay host, so sign-in happens in the shared LoginModal and the
 * customer stays on /checkout throughout — there is no intermediate sign-in PAGE and no redirect to
 * Home. On success the cart flips to server mode and the same route re-renders into the real checkout.
 */

export type CheckoutGateView =
  | 'loading'          // cart context not ready yet → skeleton
  | 'signin'           // signed out, login modal OPEN → show the checkout skeleton behind it (no gate page)
  | 'signin-dismissed' // signed out, modal CLOSED (never opened or dismissed) → a quiet fallback with Sign in
  | 'empty'            // signed in, cart empty → empty-cart gate
  | 'ready';           // signed in, has items → render checkout

/**
 * Open the login modal automatically the first time a signed-out customer reaches checkout, so a
 * Checkout click goes straight to the modal with no extra "Sign in" page. Latched by `alreadyOpened`
 * so a dismissal is respected (we never fight the customer by reopening it on the next render).
 */
export function shouldAutoOpenLogin(ready: boolean, isServer: boolean, alreadyOpened: boolean): boolean {
  return ready && !isServer && !alreadyOpened;
}

export function checkoutGateView(args: {
  ready: boolean;
  isServer: boolean;     // cart mode === 'server' (a validated sign-in)
  modalOpen: boolean;    // the shared LoginModal is open
  cartCount: number | null;
}): CheckoutGateView {
  const { ready, isServer, modalOpen, cartCount } = args;
  if (!ready) return 'loading';
  if (!isServer) return modalOpen ? 'signin' : 'signin-dismissed';
  if ((cartCount ?? 0) === 0) return 'empty';
  return 'ready';
}
