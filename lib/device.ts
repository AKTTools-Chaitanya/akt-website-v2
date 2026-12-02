import { cookies } from 'next/headers';
import { randomUUID } from 'crypto';
import { config } from './config';

/**
 * Stable, server-generated, browser-specific device identifier for the shared cart.
 *
 * The shared New-App cart APIs key a GUEST cart on `device_id` (= the backend's `user_session`).
 * The website issues its OWN opaque UUID, stored in a secure **httpOnly** cookie the browser JS can
 * never read or set — so a browser cannot supply an arbitrary device id, and one browser's guest
 * cart is isolated from another's (verified on staging: a different device_id sees an empty cart).
 *
 * This is NOT an authenticated identity — a logged-in, account-bound cart requires a react-api
 * token, which the website's current (storefront_v2) auth does not issue; see the 4B.1 report.
 */
const DEVICE_COOKIE = 'akt_device';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** Read the device id, minting + persisting one on first use. Server-only (uses httpOnly cookies). */
export function getOrCreateDeviceId(): string {
  const jar = cookies();
  const existing = jar.get(DEVICE_COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
  const id = `w_${randomUUID()}`;
  jar.set(DEVICE_COOKIE, id, { httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/', maxAge: ONE_YEAR });
  return id;
}

/** Read-only accessor (no mint) — for places that must not set a cookie (e.g. a GET during render). */
export function peekDeviceId(): string | undefined {
  return cookies().get(DEVICE_COOKIE)?.value;
}
