/**
 * Login success helpers (G3 Login Redesign L1) — tiny, pure and framework-free so the success state's
 * display logic is unit-tested without a DOM (the component itself has no node-env test harness).
 *
 * Nothing here talks to the backend or decides anything about authentication; it only formats what the
 * client already holds (the number the customer typed) for the confirmation card. The raw-token
 * contract, OTP validation and session are untouched.
 */

/**
 * Format a mobile number for the success card as `+91 98765 43210`.
 *
 * The input is whatever the phone field held; we normalise to the last 10 digits (the same slice the
 * modal sends to the backend) and group 5 + 5. Anything that is not a clean 10-digit number is shown
 * with the digits we have rather than throwing — the card is cosmetic and must never crash a
 * successful sign-in.
 */
export function formatSigninPhone(input: string): string {
  const digits = (input || '').replace(/\D+/g, '').slice(-10);
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return digits ? `+91 ${digits}` : '+91';
}
