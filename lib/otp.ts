/**
 * OTP helpers (G3 Login L2) — pure + isomorphic so they unit-test without a DOM. The React pieces
 * (components/OtpInput.tsx, lib/useWebOtp.ts, the LoginModal wiring) build on these.
 *
 * Parity source of truth: the New App (src/api/services/auth.ts + src/api/errors.ts). The OTP is a
 * SIX-digit code (backend `generateRandomMobileOTPNumber(6)`), valid 10 minutes.
 */
export const OTP_LENGTH = 6;

/**
 * Seconds to wait before offering "resend" after a SUCCESSFUL send/resend.
 *
 * This mirrors the New App's `RESEND_AFTER_SEC = 60` exactly. The backend send/resend responses
 * (`api-mobile-login` / `api-resend-otp`) do NOT carry a cooldown field — the number is derived from
 * the server's own rules: a 30 s controller cooldown plus a 60 s rate-limit window (flag on in prod).
 * Offering resend after 60 s never races the server. If the server DOES rate-limit a resend it says so
 * in its message ("Please wait N seconds…"); that number is parsed below and WINS over this default.
 */
export const RESEND_AFTER_SEC = 60;

/** Keep only digits, capped at the OTP length. Used for typing, paste, autofill and WebOTP delivery. */
export function sanitizeOtp(raw: string | null | undefined, len: number = OTP_LENGTH): string {
  return (raw ?? '').replace(/\D+/g, '').slice(0, len);
}

/**
 * Pull the server-enforced cooldown out of a throttle message, or null when the message is not a
 * throttle. Ported from the New App's `classifyMessage`: the exact "Please wait 30 seconds…" string,
 * the parametrised "Please wait N seconds…" form, and the 10-minute quota. Never guesses a number.
 */
export function parseResendCooldownSec(message: string | null | undefined): number | null {
  const msg = (message ?? '').trim();
  if (!msg || !/wait/i.test(msg)) return null;
  if (/\b10\s+minutes\b/i.test(msg)) return 600;
  const m = /wait\s+(\d{1,4})\s+seconds?\b/i.exec(msg);
  return m ? Number(m[1]) : null;
}

/**
 * Duplicate-verification guard (ported from the New App OtpScreen's inFlight/lastSubmitted refs):
 * ONE complete OTP value produces at most ONE verification request, whatever re-renders, auto-fill,
 * WebOTP delivery or button presses occur. The same code is only re-submitted after a RETRYABLE
 * failure (a transport/server blip — not a wrong/expired code).
 */
export function shouldSubmitOtp(args: {
  code: string;
  inFlight: boolean;
  lastSubmitted: string | null;
  lastWasRetryable: boolean;
}): boolean {
  const { code, inFlight, lastSubmitted, lastWasRetryable } = args;
  if (inFlight) return false;
  if (sanitizeOtp(code).length !== OTP_LENGTH) return false;
  if (lastSubmitted === code && !lastWasRetryable) return false;
  return true;
}

/* --------------------------------- WebOTP (progressive enhancement) --------------------------------- */

/** The minimal shape of the WebOTP credential the browser returns. */
export interface OtpCredentialLike { code?: unknown }
export interface CredentialsContainerLike {
  get(options: { otp: { transport: string[] }; signal?: AbortSignal }): Promise<OtpCredentialLike | null>;
}
export interface NavigatorLike { credentials?: CredentialsContainerLike }

/**
 * Is the WebOTP API present? It exists only in a secure context on Chromium/Android (the `OTPCredential`
 * interface on the global). iOS Safari and Firefox do not expose it — there, auto-read falls back to the
 * `autocomplete="one-time-code"` keyboard heuristic, and manual entry always works.
 */
export function webOtpSupported(globalLike: unknown): boolean {
  return typeof globalLike === 'object' && globalLike !== null && 'OTPCredential' in (globalLike as Record<string, unknown>);
}

/**
 * Request one SMS OTP via WebOTP. Resolves to the numeric code, or null for EVERY non-delivery:
 * unsupported, our own abort (modal close / resend / number change / unmount), permission denial,
 * timeout, or any error. The code is returned to the caller and NEVER logged or persisted here.
 *
 * NOTE: WebOTP only fires when the SMS carries the origin-bound final line `@<host> #<otp>`. The AKT
 * OTP SMS does not yet include it (see the L2 report) — so against today's SMS this resolves to null
 * and the flow falls back cleanly to manual entry. The plumbing is correct and ready the moment the
 * SMS template gains that line; nothing else needs to change.
 */
export async function requestWebOtp(nav: NavigatorLike | undefined, signal: AbortSignal): Promise<string | null> {
  const cc = nav?.credentials;
  if (!cc || typeof cc.get !== 'function') return null;
  try {
    const cred = await cc.get({ otp: { transport: ['sms'] }, signal });
    const code = cred && typeof cred.code === 'string' ? cred.code : '';
    const clean = sanitizeOtp(code);
    return clean.length === OTP_LENGTH ? clean : null;
  } catch {
    // AbortError (we cancelled), NotAllowedError (denied), timeout, or unsupported — all non-fatal.
    return null;
  }
}
