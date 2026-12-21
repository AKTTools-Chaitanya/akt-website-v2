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
 * Pay-button gating (AKT-CKGATE — what the Pay affordance shows and whether it is live).
 *
 * Extracted from the 1200-line checkout route so every permutation of "can this cart pay, and if not
 * why" is unit-tested without a DOM. Mirrors the New App's ReviewScreen: the pay button names the ONE
 * missing step (a courier) when that is all that stands in the way, and otherwise lists the server's
 * own block reasons. The server summary stays the sole authority — this maps its `ready`/`reasons` into
 * the button's label, enabled state and the reason lines; it never decides payability itself.
 * ------------------------------------------------------------------------------------------------ */

export interface PayGate {
  /** the cart is server-ready, a courier is chosen, and nothing is placing → the order can be placed. */
  canPay: boolean;
  /** server-ready but no courier chosen yet → the button opens the delivery list (never refuses the tap). */
  needsDelivery: boolean;
  /** the Pay button's `disabled`. `needsDelivery` is intentionally ENABLED (choosing a courier is free). */
  disabled: boolean;
  /** the Pay button label. */
  primary: 'Placing…' | 'Select delivery option' | 'Continue payment' | 'Place order';
  /** reason CODES for the pay-card bullets; `out_of_stock` is dropped when a dedicated unavailable banner
   *  already names those lines, so the bullet is not a vaguer duplicate. The route maps codes → copy. */
  reasons: string[];
  /** true when the single-line blocker is "select a delivery option" (takes precedence over a reason). */
  blockerDelivery: boolean;
  /** the reason CODE for the single-line blocker when the cart is not ready and a courier IS chosen; else
   *  null. Taken from the RAW first reason (not the filtered `reasons`), matching the route's prior copy. */
  blockerReason: string | null;
}

/**
 * `ready`/`hasSummary`/`reasons`/`unavailableCount` come straight from the server CheckoutSummary (null
 * summary → ready:false, hasSummary:false). `placing` is the in-flight place, `deliveryChosen` is true
 * when a courier is picked OR there are no options, `walletOutstanding` is a committed/held wallet
 * allocation on a resumed same-basket order (→ "Continue payment"). needsDelivery and a not-ready
 * blocker are mutually exclusive (needsDelivery requires ready).
 */
export function payGateView(args: {
  ready: boolean;
  hasSummary: boolean;
  reasons: readonly string[];
  unavailableCount: number;
  placing: boolean;
  deliveryChosen: boolean;
  walletOutstanding: boolean;
}): PayGate {
  const { ready, hasSummary, reasons, unavailableCount, placing, deliveryChosen, walletOutstanding } = args;
  const canPay = ready && !placing && deliveryChosen;
  const needsDelivery = ready && !deliveryChosen;
  const notReady = hasSummary && !ready;
  const bullets = notReady
    ? reasons.filter((r) => !(r === 'out_of_stock' && unavailableCount > 0))
    : [];
  const primary: PayGate['primary'] = placing
    ? 'Placing…'
    : needsDelivery
      ? 'Select delivery option'
      : walletOutstanding
        ? 'Continue payment'
        : 'Place order';
  const disabled = placing ? true : needsDelivery ? false : !canPay;
  return {
    canPay,
    needsDelivery,
    disabled,
    primary,
    reasons: bullets,
    blockerDelivery: needsDelivery,
    blockerReason: !needsDelivery && notReady ? (reasons[0] ?? null) : null,
  };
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
 *
 * The WALLET is NOT gated on the courier: it applies to the goods total, which is known before a courier
 * is chosen, so a "Paid from wallet" deduction reflects as soon as the toggle is on — matching the New
 * App (`ReviewScreen` shows the wallet line on `showWalletRow && c.walletOn`, never on `c.option`). Only
 * the DELIVERY charge is deferred. (A regression from the first P1-05 cut suppressed the wallet until a
 * courier was chosen, so the toggle read "Applied to this order" while the total ignored it — AKT-V2-P1-06.)
 */
export function checkoutDisplayPricing(args: {
  totals: CheckoutDisplayTotals | null | undefined;
  deliveryChosen: boolean;
  wallet: CheckoutDisplayWallet | null | undefined;
  walletOn: boolean;        // live wallet toggle, or a committed server allocation
  useWalletToggle: boolean; // the live toggle alone
  walletOutstanding?: boolean; // a committed, held wallet allocation on a resumed same-basket order
  fallbackGrandPaise?: number; // cart grand when the summary has not loaded yet
}): CheckoutDisplayPricing {
  const { totals, deliveryChosen, wallet, walletOn, useWalletToggle, walletOutstanding } = args;
  const grandPaise = totals ? totals.grand_paise : (args.fallbackGrandPaise ?? 0);
  const shippingPaise = totals?.shipping_paise ?? 0;
  // AKT-V2-P1-11: the "Paid from wallet" row follows the live toggle OR a committed/held allocation on a
  // resumed order (New App gates it on `c.walletOn` = committedWallet, true when the resumed order holds
  // wallet money even though the live toggle reads off). Without the `walletOutstanding` arm, a resumed
  // wallet order split the total but DROPPED the "Paid from wallet" line from Price details, leaving the
  // reduction unexplained there (the deliberate New-App AKT-H2UI fix).
  const walletRowVisible = Boolean((useWalletToggle || walletOutstanding) && wallet && wallet.applied_paise > 0);

  if (!deliveryChosen) {
    // Only the DELIVERY charge is unknown: strip the server's default-courier charge from the row ("—")
    // and the total. The wallet still applies to the goods total (reflects now, like the New App).
    const goodsPaise = grandPaise - shippingPaise;
    const walletReduces = Boolean(walletOn && wallet && wallet.applied_paise > 0);
    // Cap at the goods total so a wallet larger than the goods can never drive the displayed total
    // negative before the delivery charge is added.
    const appliedPaise = walletReduces ? Math.min(wallet!.applied_paise, goodsPaise) : 0;
    const payablePaise = goodsPaise - appliedPaise;
    return {
      deliveryChargePaise: null,
      totalPaise: payablePaise,
      label: appliedPaise > 0 && payablePaise > 0 ? 'Pay online' : 'To pay',
      showWalletApplied: walletRowVisible,
    };
  }
  // The wallet applies whenever the server committed an allocation (applied_paise > 0) — INCLUDING a
  // full cover, where online_paise === 0 and the headline must read ₹0. Keying the split on
  // online_paise > 0 (the earlier test) fell back to the full pre-wallet grand on full cover, so the
  // panel showed "Paid from wallet −₹X" against a "Total ₹X" headline, off by the entire wallet
  // (AKT-V2-P1-07). online_paise = grand − applied, so it is the correct payable in every case.
  const walletApplied = Boolean(walletOn && wallet && wallet.applied_paise > 0);
  const onlinePaise = wallet?.online_paise ?? 0;
  return {
    deliveryChargePaise: shippingPaise,
    totalPaise: walletApplied ? onlinePaise : grandPaise,
    label: walletApplied && onlinePaise > 0 ? 'Pay online' : 'To pay',
    showWalletApplied: walletRowVisible,
  };
}
