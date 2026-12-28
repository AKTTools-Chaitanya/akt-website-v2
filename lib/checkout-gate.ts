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
  hasOutstanding?: boolean; // a resumable, non-terminal outstanding order exists (AKT-UPIRETURN)
}): CheckoutGateView {
  const { ready, isServer, modalOpen, cartCount, hasOutstanding } = args;
  if (!ready) return 'loading';
  if (!isServer) return modalOpen ? 'signin' : 'signin-dismissed';
  // AKT-UPIRETURN: the empty-cart gate fires ONLY when there is no resumable order to continue. A
  // customer returning from an external UPI app has an outstanding, non-terminal order whose basket the
  // live cart may momentarily not back (a remount re-read, or a cart changed elsewhere); treating that
  // as "empty cart" would strand them off the resumable checkout. The New App keeps its Review screen up
  // on the outstanding order, never the raw cart. So: empty cart WITH an outstanding order → resume
  // (ready); empty cart WITHOUT one → empty. `hasOutstanding` comes from the authoritative
  // /api/checkout/outstanding, which already excludes terminal/expired orders.
  if ((cartCount ?? 0) === 0 && !hasOutstanding) return 'empty';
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

/* --------------------------------------------------------------------------------------------------
 * AKT-SELRESTORE — the on-entry delivery selection.
 *
 * The web Checkout remounts with fresh state after the Cashfree redirect, so without this it reverts
 * to the DEFAULT address + default courier — which no longer matches the basketKey the outstanding
 * order was placed under, so the committed wallet is dropped (the New App keeps address + courier in
 * memory across the UPI round-trip and never regresses). This pure decision chooses what the entering
 * page should pre-select: the raw selection of an outstanding order when its address still exists,
 * otherwise the customer's default address (and whether to prompt for one when the book is empty).
 * -------------------------------------------------------------------------------------------------- */

export interface OutstandingSelection {
  address_id: string | null;
  shipping_id: string | null;
  // The wallet INTENT the order was submitted with (record-only), re-checked on entry alongside a
  // genuinely restored selection so a terminal return re-applies the wallet to the fresh order.
  wallet?: boolean;
  // AKT-GSTCALLER: record-only GST invoice + caller the resumed order was placed with, re-shown on
  // entry. Not used by resolveEntrySelection (they do not affect the delivery selection); the page
  // prefills them only alongside a genuinely restored selection. Absent on pre-release orders.
  gst_company?: string | null;
  gst_number?: string | null;
  agent_id?: string | null;
  // AKT-BILLRESTORE (DEFECT B): record-only separate billing/second address, re-shown on entry alongside a
  // genuinely restored selection. The page validates it against the live book before applying.
  billing_address_id?: string | null;
  // DEFECT A: false when the restored order is terminal — its SELECTIONS are restored but it is NOT a
  // resumable order (the page shows a fresh "Pay", not "Continue payment"). `order_id` is null in that case.
  resumable?: boolean;
}
export interface EntrySelection {
  /** The address to select, or null when the customer has none (then openAddressSheet is true). */
  addressId: number | null;
  /** The courier to re-select — ONLY set when an outstanding selection was restored, else null. */
  shippingId: string | null;
  /** True when the outstanding selection was applied (so the courier-reset effect is skipped once). */
  restored: boolean;
  /** True when there is no address to select — prompt the customer to add one. */
  openAddressSheet: boolean;
}

/**
 * Decide the entering Checkout's delivery selection. Pure + total.
 *   - A restored address is honoured ONLY when it still exists in the customer's live address book — a
 *     since-deleted one falls back to the default (the basket is then genuinely different and the
 *     wallet correctly will not restore).
 *   - The courier is carried ONLY alongside a restored address; a fresh entry never pre-picks one
 *     (New-App parity: nothing pre-selected until the customer chooses).
 */
export function resolveEntrySelection(args: {
  restored: OutstandingSelection | null;
  addresses: Array<{ id: number; is_default?: boolean }>;
}): EntrySelection {
  const { restored, addresses } = args;
  const restoredId = restored?.address_id ?? null;
  if (restoredId !== null && addresses.some((a) => String(a.id) === restoredId)) {
    return { addressId: Number(restoredId), shippingId: restored?.shipping_id ?? null, restored: true, openAddressSheet: false };
  }
  const def = addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id ?? null;
  return { addressId: def, shippingId: null, restored: false, openAddressSheet: def === null };
}

/** AKT-COURIERGONE: what the customer reads when the courier they chose is no longer offered. `id` = "standard:Name". */
export const courierGoneMessage = (id: string) => `${courierName(id)} is not available right now. Please choose another delivery option.`;
export const courierName = (id: string) => id.replace(/^(standard|fast):/, '');
