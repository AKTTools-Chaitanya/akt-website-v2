import { cookies } from 'next/headers';
import { config } from './config';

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
