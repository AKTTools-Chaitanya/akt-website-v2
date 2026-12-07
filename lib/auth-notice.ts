/**
 * Signed-out "reason" surfaced on the login modal (G3 Login L3), mirroring the New App's
 * `SignedOutReason`. Only two reasons produce a notice:
 *   - 'expired' — the session was found dead (token rotated/invalid). Set by resolveSession when a
 *     PRESENT token fails validation (never on a mere network blip).
 *   - 'deleted' — the account was deleted. The backend has NO login-time deleted signal (it blanks
 *     the phone, so the same number starts a fresh account), so this is CLIENT-origin only: the
 *     account-deletion teardown (Phase 3, not yet built) will set it. See the L3 report.
 * 'logout' is intentionally silent — an ordinary sign-out needs no banner.
 *
 * Transport is a readable (NON-httpOnly) short-lived cookie: the server sets it, the client login
 * modal reads and clears it. This module is pure + isomorphic so it is unit-tested without a DOM;
 * the cookie WRITE lives in lib/auth.ts (server, next/headers).
 */
export type AuthNoticeReason = 'expired' | 'deleted';

export const AUTH_NOTICE_COOKIE = 'akt_auth_notice';
export const AUTH_NOTICE_MAX_AGE = 600; // 10 min — long enough to reach the next sign-in, short enough not to linger

const REASONS: readonly AuthNoticeReason[] = ['expired', 'deleted'];

/** Validate an arbitrary value into a known reason, or null. */
export function parseAuthNotice(raw: string | null | undefined): AuthNoticeReason | null {
  return typeof raw === 'string' && (REASONS as readonly string[]).includes(raw) ? (raw as AuthNoticeReason) : null;
}

/** Extract the reason from a `document.cookie` string (client). Pure — the DOM wrapper passes the string. */
export function readAuthNoticeFromCookieString(cookieString: string | null | undefined): AuthNoticeReason | null {
  if (!cookieString) return null;
  for (const part of cookieString.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === AUTH_NOTICE_COOKIE) {
      try { return parseAuthNotice(decodeURIComponent(part.slice(eq + 1).trim())); } catch { return null; }
    }
  }
  return null;
}
