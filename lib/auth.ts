import { cookies } from 'next/headers';
import { config } from './config';
import { AUTH_NOTICE_COOKIE, AUTH_NOTICE_MAX_AGE, type AuthNoticeReason } from './auth-notice';

/**
 * Auth bridge: V2 reuses the existing app OTP login. On verify, the shared react-api returns an
 * `app_access_token`; we store it in a secure, httpOnly cookie (never exposed to browser JS).
 * All authed API calls read this token server-side and send it as the **raw** `Authorization`
 * header (NO `Bearer` prefix) — exactly what the mobile app does and what `checkValiadAppUser`
 * matches. No new auth backend is built; the token is opaque to us (never parsed).
 */
export function setAuthToken(token: string, expiresAt?: string) {
  // Mirror the server session lifetime onto the cookie so the two expire together.
  const fallback = 60 * 60 * 24 * 30; // 30 days
  let maxAge = fallback;
  if (expiresAt) {
    const secs = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
    if (Number.isFinite(secs) && secs > 0) maxAge = secs;
  }
  cookies().set(config.authCookieName, token, {
    httpOnly: true,
    secure: config.cookieSecure, // Secure on HTTPS (prod/staging); off on HTTP dev so the cookie isn't dropped
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
}

export function getAuthToken(): string | undefined {
  return cookies().get(config.authCookieName)?.value;
}

export function clearAuthToken() {
  cookies().delete(config.authCookieName);
  // Also purge any stale pre-cutover storefront_v2 cookie so it can never linger.
  cookies().delete(config.legacyAuthCookieName);
}

export function isLoggedIn(): boolean {
  return Boolean(getAuthToken());
}

/**
 * Set the login-modal "reason" notice (L3). A readable (NON-httpOnly) short-lived cookie — the client
 * modal reads and clears it. Called server-side only: resolveSession sets 'expired' when it clears a
 * dead token; the account-deletion teardown (Phase 3) will set 'deleted'. Not a security cookie: it
 * carries no identity, only which message to show. Must be written from a route handler / action.
 */
export function setAuthNotice(reason: AuthNoticeReason) {
  cookies().set(AUTH_NOTICE_COOKIE, reason, {
    httpOnly: false, // the client login modal reads it
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: AUTH_NOTICE_MAX_AGE,
  });
}

export function clearAuthNotice() {
  cookies().delete(AUTH_NOTICE_COOKIE);
}
