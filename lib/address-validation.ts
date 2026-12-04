/**
 * Address field rules + default resolution — pure logic (no React) so the form and its tests agree.
 * Ported from the New App (src/lib/addressValidation.ts + domain effectiveDefaultId), which exists
 * because "required" was the only rule: a house number of "A" or "…" was accepted by the form AND
 * the backend (addaddress_post sets `required` + a 6-digit pincode regex, no minimum length).
 *
 * The rule counts MEANINGFUL characters, not characters: Indian addresses are full of legitimate
 * punctuation ("A-302", "B/12", "Shop 5, 2nd Flr"), so separators are stripped before counting rather
 * than rejected. "...", "---" or "   " then count as zero and fail, while every real format passes.
 * It is deliberately NOT a pattern match — guessing the shape of a valid Indian address is how you
 * reject someone's real one.
 */

/** Separators and punctuation that carry no information on their own. */
const NOISE = /[\s.,\-_/\\#'"()[\]{}*&^%$@!?:;+=|~`<>]/g;

/** Letters and digits only — whitespace and punctuation do not count towards a minimum. */
export function meaningfulLength(value: string): number {
  return value.replace(NOISE, '').length;
}

export const MIN = { name: 2, line1: 3, line2: 3, city: 2 } as const;

export type FieldError = string | null;

export function validateName(v: string): FieldError {
  if (v.trim() === '') return 'Enter the full name';
  return meaningfulLength(v) < MIN.name ? 'Enter the full name' : null;
}
export function validateLine1(v: string): FieldError {
  if (v.trim() === '') return 'Enter the house / flat / shop number';
  return meaningfulLength(v) < MIN.line1 ? 'Add a bit more — e.g. A-302, 12B, Shop 5' : null;
}
/** Optional: blank is valid, but a token like "B" is not. */
export function validateLine2(v: string): FieldError {
  if (v.trim() === '') return null;
  return meaningfulLength(v) < MIN.line2 ? 'Add a bit more, or leave this empty' : null;
}
export function validateCity(v: string): FieldError {
  if (v.trim() === '') return 'City comes from the pincode';
  return meaningfulLength(v) < MIN.city ? 'Enter a valid city' : null;
}
export function isPincodeFormat(v: string): boolean {
  return /^\d{6}$/.test(v);
}

export type AddressFields = { name: string; line1: string; line2: string; city: string; pincode: string };

export function addressErrors(d: AddressFields): Record<keyof AddressFields, FieldError> {
  return {
    name: validateName(d.name),
    line1: validateLine1(d.line1),
    line2: validateLine2(d.line2),
    city: validateCity(d.city),
    pincode: isPincodeFormat(d.pincode) ? null : 'Enter a 6-digit pincode',
  };
}

/**
 * `pincodeResolved` is part of the contract, not a nicety: a pincode the server does not recognise is
 * not deliverable, and the city shown beside it was filled from that same lookup. Saving before it
 * resolves would store an address the courier step then rejects.
 */
export function isAddressReady(d: AddressFields, pincodeResolved: boolean): boolean {
  if (!pincodeResolved) return false;
  return Object.values(addressErrors(d)).every((e) => e === null);
}

/**
 * The effective default address — the FIRST row flagged `is_default` in the server's order. The server
 * does NOT enforce a single default (measured on staging: customers held >1 flagged row, one held 23),
 * so the per-row flag alone cannot answer "which is the default". Every surface asks this instead, so
 * they all name the same one and only one "Default" badge ever shows. null when none is flagged.
 */
export function effectiveDefaultId(addresses: readonly { id: number; is_default: boolean }[]): number | null {
  const d = addresses.find((a) => a.is_default);
  return d ? d.id : null;
}
