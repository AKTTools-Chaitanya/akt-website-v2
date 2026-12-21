/**
 * AKT-WALLETROW — the checkout wallet row's state decisions (New-App ReviewScreen parity).
 *
 * Separate from the price math (that is checkoutDisplayPricing). This answers: is the wallet "on",
 * should the row show at all, which caption applies, and whether the toggle label names the applied
 * amount. The error-prone parts — a RESUMED order reads "on" from the server's committed amount even
 * with the live toggle off; the row hides only on a true zero (no balance, nothing applied/held, no
 * restore); the caption precedence restoring > applied > held > available — are pinned by unit tests.
 * Pure: returns a caption KIND + paise amounts; the route maps those to copy, so the wording lives with
 * the UI. No DOM, no formatting, no network.
 */

export interface WalletInfo {
  available_paise: number;
  applied_paise: number;
  held_paise: number;
  /** a committed/held allocation on a resumed same-basket order. */
  outstanding?: boolean;
}

export type WalletCaption =
  | 'restoring'           // a status re-check is in flight — the amount is protected
  | 'applied'             // the wallet is applied to this order
  | 'applied_outstanding' // applied on a resumed order — "safe, released if the payment doesn't complete"
  | 'held'                // money is held for this order (not yet applied)
  | 'available';          // just the spendable balance

export interface WalletRow {
  /** the wallet is "on": the live toggle OR a server-committed amount (a resumed order). */
  on: boolean;
  /** show the wallet row at all (a balance, an applied/held amount, or a restore in flight). */
  show: boolean;
  /** which caption copy the route should render. */
  caption: WalletCaption;
  appliedPaise: number;
  heldPaise: number;
  availablePaise: number;
  /** the toggle label names the applied amount ("₹X from wallet") instead of "Use wallet balance". */
  showAmountLabel: boolean;
}

export function walletRowView(args: {
  wallet: WalletInfo | null | undefined;
  useWalletToggle: boolean;
  restoring: boolean;
}): WalletRow {
  const { wallet, useWalletToggle, restoring } = args;
  const appliedPaise = wallet?.applied_paise ?? 0;
  const heldPaise = wallet?.held_paise ?? 0;
  const availablePaise = wallet?.available_paise ?? 0;

  // "on" keys off the server's applied amount too, so a resumed order whose wallet was committed reads on
  // even when the live toggle is off — the money is already allocated.
  const on = useWalletToggle || appliedPaise > 0;
  const show = !!wallet && (availablePaise > 0 || appliedPaise > 0 || heldPaise > 0 || restoring);

  const caption: WalletCaption = restoring
    ? 'restoring'
    : appliedPaise > 0
      ? (wallet?.outstanding ? 'applied_outstanding' : 'applied')
      : heldPaise > 0
        ? 'held'
        : 'available';

  return {
    on,
    show,
    caption,
    appliedPaise,
    heldPaise,
    availablePaise,
    showAmountLabel: on && appliedPaise > 0,
  };
}
