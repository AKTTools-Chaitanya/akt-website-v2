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

/* --------------------------------------------------------------------------------------------------
 * Checkout price-panel display (AKT-V2-P1-05 — delivery-charge parity with the New App).
 * ------------------------------------------------------------------------------------------------ */

export interface CheckoutDisplayTotals { grand_paise: number; shipping_paise: number }
export interface CheckoutDisplayWallet { applied_paise: number; online_paise: number }

export interface CheckoutDisplayPricing {
  /** paise for the "Delivery charge(s)" row, or null when no courier is chosen yet (render "—"). */
  deliveryChargePaise: number | null;
  /** paise for the headline "Total amount" / "Pay online now". */
  totalPaise: number;
  /** headline label — "Pay online" only when a wallet split actually applies. */
  label: 'To pay' | 'Pay online';
  /** whether the "Paid from wallet" reduction row should show. */
  showWalletApplied: boolean;
}

/**
 * New App parity (ReviewScreen AKT-CKDELIV / DeliveryOptions "no charge appears anywhere until they
 * have made it"): BEFORE a courier is chosen, no delivery charge appears and the headline total
 * EXCLUDES it. The server summary defaults to the first courier and bakes its charge into
 * `grand_paise`/`shipping_paise`, but that figure must never be shown as if the customer had accepted
 * it — otherwise the price panel reads "₹99 / shipping-inclusive total" while the pay button still
 * reads "Select delivery option" (the reported self-contradiction). Once a courier is chosen the
 * summary has re-priced on `shipping_method` and every figure is the server's own, wallet split and all.
 *
 * `deliveryChosen` is true when the customer picked a courier OR there are no options to pick (an
 * unserviceable address is gated elsewhere by the summary's own reason, not here).
 */
export function checkoutDisplayPricing(args: {
  totals: CheckoutDisplayTotals | null | undefined;
  deliveryChosen: boolean;
  wallet: CheckoutDisplayWallet | null | undefined;
  walletOn: boolean;        // live wallet toggle, or a committed server allocation
  useWalletToggle: boolean; // the live toggle alone (drives the "Paid from wallet" row, as before)
  fallbackGrandPaise?: number; // cart grand when the summary has not loaded yet
}): CheckoutDisplayPricing {
  const { totals, deliveryChosen, wallet, walletOn, useWalletToggle } = args;
  const grandPaise = totals ? totals.grand_paise : (args.fallbackGrandPaise ?? 0);
  const shippingPaise = totals?.shipping_paise ?? 0;

  if (!deliveryChosen) {
    // No courier chosen: strip the server's default-courier charge from both the row and the total.
    return { deliveryChargePaise: null, totalPaise: grandPaise - shippingPaise, label: 'To pay', showWalletApplied: false };
  }
  const walletSplit = Boolean(walletOn && wallet && wallet.online_paise > 0);
  return {
    deliveryChargePaise: shippingPaise,
    totalPaise: walletSplit ? wallet!.online_paise : grandPaise,
    label: walletSplit && wallet!.applied_paise > 0 ? 'Pay online' : 'To pay',
    showWalletApplied: Boolean(useWalletToggle && wallet && wallet.applied_paise > 0),
  };
}
