import { NextResponse } from 'next/server';
import { logout } from '@/lib/auth-api';
import { getAuthToken, clearAuthToken } from '@/lib/auth';
import { clearIdentity } from '@/lib/checkout-identity';

/**
 * POST → shared react-api `api-logout` (the backend blanks the server-side token), then clear the
 * website auth cookie. Idempotent and best-effort: an already-invalid token still clears cleanly.
 *
 * Preserves the `akt_device` guest cookie (NOT touched) and never deletes the backend cart — the
 * account cart stays with the customer; the browser simply returns to its guest device cart.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST() {
  const token = getAuthToken();
  if (token) await logout(token); // best-effort server-side invalidation
  clearAuthToken(); // clears akt_app_token (+ legacy akt_v2_auth); leaves akt_device untouched
  // F7: also clear the signed checkout identity so a logged-out (or next, different) user on this
  // browser does not inherit a stale order reference. Same name/path as it was written with; UID
  // binding + expiry are unchanged, and the guest akt_device cart cookie is left intact.
  clearIdentity();
  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
}
