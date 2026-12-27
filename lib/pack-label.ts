/**
 * How a minimum order is described, everywhere it is shown. Words only: quantities are worked out elsewhere.
 *
 * jump > 1  → sold in packs ("Pack of 30").
 * jump = 1  → any number from the minimum up ("Minimum 3"), so "pack" would be wrong.
 * jump unknown (a listing that does not send it) → "Minimum 3", which is true either way.
 */
type Jump = number | null | undefined;

export const isPack = (min: number, jump: Jump): boolean => min > 1 && Number(jump) > 1;

/** Short label under a product name; '' when one piece can be bought. */
export function minimumLabel(min: number, jump: Jump): string {
  if (!(min > 1)) return '';
  return isPack(min, jump) ? `Pack of ${min}` : `Minimum ${min}`;
}

/** The cart line's label: a pack also says its step when that differs from the pack size. */
export function cartMinimumLabel(min: number, jump: Jump): string {
  const label = minimumLabel(min, jump);
  return isPack(min, jump) && Number(jump) !== min ? `${label} · steps of ${jump}` : label;
}

/** The add button. `qty` is the number the tap adds (the minimum unless the customer chose more). */
export function addLabel(min: number, jump: Jump, qty: number = min): string {
  if (!(min > 1)) return 'Add to cart';
  return isPack(min, jump) ? `Add pack of ${min}` : `Add ${qty} to cart`;
}
