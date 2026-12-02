import { getAuthToken, clearAuthToken } from './auth';
import { getProfile, type AuthUser } from './auth-api';
import { clearIdentity } from './checkout-identity';

/**
 * Server-side session resolution — the single place BFF routes use to turn the httpOnly auth cookie
 * into a validated, forwardable session. Keeps token handling out of the individual routes.
 */
export interface Session {
  /** The RAW app_access_token to forward as `Authorization: <token>` (no Bearer). */
  token: string;
  /** The token owner, resolved by the backend (never from a browser-supplied id). */
  user: AuthUser;
}

/**
 * Validate the session against the backend (api-get-profile) and return the owner. A stale/invalid
 * cookie is CLEARED (self-heal) and the result is `null` (unauthenticated) — an auth failure is
 * never silently treated as a guest success. Use for authenticated READS and to gate the UI.
 */
export async function validatedSession(): Promise<Session | null> {
  const token = getAuthToken();
  if (!token) return null;
  const user = await getProfile(token);
  if (!user) {
    clearAuthToken(); // the token was rotated by another login or blanked by logout — drop it
    // F7: the auth session is dead, so drop the checkout identity bound to it too (otherwise a stale,
    // uid-bound identity cookie would linger until its 2h expiry). clearIdentity deletes ONLY
    // akt_checkout_identity (path '/', maxAge 0); the guest akt_device cart cookie is untouched. Only
    // reached when a real token FAILED validation — never during ordinary guest browsing (the
    // `!token` guard above returns first), so a guest's cart identity is never cleared here.
    clearIdentity();
    return null;
  }
  return { token, user };
}

/**
 * The raw token for forwarding on a MUTATION, without a validation round-trip. When valid the
 * backend scopes the write to the account (email); when stale it falls back to the guest device
 * cart, and the next `validatedSession()` read reconciles and clears the cookie.
 */
export function sessionToken(): string | undefined {
  return getAuthToken();
}
