import { getAuthToken, clearAuthToken, setAuthNotice } from './auth';
import { getProfile, type AuthUser, type ProfileResult } from './auth-api';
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
 * The four outcomes of resolving the auth cookie. 'expired' and 'network' are deliberately distinct:
 * only a DEAD token is an expiry; a backend/transport fault must never be treated as one (L3).
 */
export type SessionState =
  | { state: 'auth'; session: Session }
  | { state: 'expired' }
  | { state: 'network' }
  | { state: 'guest' };

/**
 * Pure mapping from (token, api-get-profile result) → session state. No cookies touched here, so the
 * decision is unit-tested in isolation. A missing result is treated as transient ('network'), never
 * as expiry — fail safe toward keeping the customer signed in.
 */
export function sessionStateFrom(token: string | undefined, profile: ProfileResult | null): SessionState {
  if (!token) return { state: 'guest' };
  if (!profile) return { state: 'network' };
  if (profile.ok) return { state: 'auth', session: { token, user: profile.user } };
  return profile.reason === 'network' ? { state: 'network' } : { state: 'expired' };
}

/**
 * Resolve the session and apply the side effects of a DEAD token ONLY:
 *   - 'expired' → self-heal (clear the token + the checkout identity bound to it, F7) and raise the
 *     'expired' login notice so the modal can explain the customer needs to sign in again.
 *   - 'network' → do NOTHING. The cookie stays, so a backend blip never logs the customer out or
 *     falsely claims their session expired; the next read reconciles.
 *   - 'guest' → untouched.
 * The notice write is best-effort (a non-critical banner must never crash a render if a caller is a
 * Server Component where cookie writes are disallowed).
 */
export async function resolveSession(): Promise<SessionState> {
  const token = getAuthToken();
  if (!token) return { state: 'guest' };
  const s = sessionStateFrom(token, await getProfile(token));
  if (s.state === 'expired') {
    // A page that is being drawn (the invoice) may not write cookies: Next throws. Then the dead cookie simply stays
    // until the next API call clears it here, instead of the page crashing.
    try {
      clearAuthToken(); // the token was rotated by another login or blanked by logout — drop it
    } catch {
      return s;
    }
    // F7: the auth session is dead, so drop the uid-bound checkout identity too (otherwise a stale
    // identity cookie would linger until its 2h expiry). clearIdentity deletes ONLY
    // akt_checkout_identity; the guest akt_device cart cookie is untouched. Never reached for a guest
    // (the no-token guard returns first) or on a network fault, so a guest's cart is never cleared.
    clearIdentity();
    try { setAuthNotice('expired'); } catch { /* cookie write unavailable in this context; banner is optional */ }
  }
  return s;
}

/**
 * Validate the session against the backend and return the owner, or null. A DEAD cookie is cleared
 * (self-heal) and an auth failure is never silently treated as a guest success. A transient network
 * fault keeps the session (returns null for THIS read without clearing). Use for authenticated READs
 * and to gate the UI.
 */
export async function validatedSession(): Promise<Session | null> {
  const s = await resolveSession();
  return s.state === 'auth' ? s.session : null;
}

/**
 * The raw token for forwarding on a MUTATION, without a validation round-trip. When valid the
 * backend scopes the write to the account (email); when stale it falls back to the guest device
 * cart, and the next `validatedSession()` read reconciles and clears the cookie.
 */
export function sessionToken(): string | undefined {
  return getAuthToken();
}
