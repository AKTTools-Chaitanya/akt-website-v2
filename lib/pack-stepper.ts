/**
 * AKT-PACKSTEP — the MOQ-aware add/stepper decisions for a PDP buy control (New-App parity).
 *
 * The New App sells many parts in packs: the first add is `min_order`, the +/- step is `jump_value`,
 * the quantity is capped at `max_order`, and stepping below the minimum REMOVES the line (you cannot
 * hold a sub-pack quantity). The PDP sticky buy bar carried this math inline; extracted here so every
 * edge — the cap, the below-min removal, the sold-out vs price-unavailable control — is unit-tested,
 * and the component only renders the returned descriptor. Pure: no cart, no tracking, no DOM.
 */

export interface Pack {
  /** minimum order quantity — the first add, and the floor below which the line is removed. */
  min: number;
  /** step size for +/- (and above the minimum). */
  jump: number;
  /** maximum order quantity, or null for no cap. */
  max: number | null;
}

export interface PackStepper {
  /** price is known and the product is in stock → the control can add. */
  canBuy: boolean;
  /** show the unavailable control instead of add/stepper (out of stock, a live refusal, or no price). */
  soldOut: boolean;
  /** the hard quantity cap (max ?? Infinity). */
  cap: number;
  /** which control the component renders. */
  mode: 'unavailable' | 'add' | 'stepper';
  /** '+' target quantity (capped); apply only when it exceeds the current qty. */
  incTo: number;
  /** '+' is disabled at the cap. */
  incDisabled: boolean;
  /** '-' result: the new quantity, and whether it drops below the minimum and removes the line. */
  dec: { to: number; removes: boolean };
  /** the add button's label — names the pack size when min > 1. */
  addLabel: string;
  /** the under-price unit line. */
  unitLabel: string;
  /** the unavailable control's text — "Out of stock" when out of stock, else "Unavailable" (no price). */
  unavailableLabel: string;
}

export function packStepper(args: {
  pack: Pack;
  qty: number;
  available: boolean;
  priceUnavailable: boolean;
  /** a live table refusal this session (stock-truth), distinct from the staler listing `available`. */
  soldOutRefusal: boolean;
}): PackStepper {
  const { pack, qty, available, priceUnavailable, soldOutRefusal } = args;
  const cap = pack.max ?? Number.POSITIVE_INFINITY;
  const canBuy = available && !priceUnavailable;
  // Sold-out replaces the control only with nothing in the cart; once a line exists the stepper stays so
  // the customer can still decrease/remove what they hold (mirrors the component's qty === 0 guard).
  const soldOut = (!available || soldOutRefusal) && qty === 0;

  const incTo = Math.min(cap, qty + pack.jump);
  const decRaw = qty - pack.jump;
  const removes = decRaw < pack.min;

  const mode: PackStepper['mode'] = soldOut || !canBuy ? 'unavailable' : qty === 0 ? 'add' : 'stepper';

  return {
    canBuy,
    soldOut,
    cap,
    mode,
    incTo,
    incDisabled: qty >= cap,
    dec: { to: removes ? 0 : decRaw, removes },
    addLabel: pack.min > 1 ? `Add pack of ${pack.min}` : 'Add to cart',
    unitLabel: pack.min > 1 ? `Min ${pack.min}${pack.jump > 1 ? ` · ×${pack.jump}` : ''}` : 'per piece',
    unavailableLabel: !available ? 'Out of stock' : 'Unavailable',
  };
}
