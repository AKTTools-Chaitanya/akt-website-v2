import { config } from './config';
import { RESEND_AFTER_SEC, parseResendCooldownSec } from './otp';

/**
 * Central server-side authentication client over the EXISTING shared New-App "react-api".
 * This is the single place that talks to the auth endpoints and the single place that knows the
 * header contract. BFF routes call these functions; they never build auth requests themselves.
 *
 * CONTRACT (verified against production source — see
 * docs/architecture/authentication-production-security-verification-2026-11-30.md):
 *   - All endpoints are POST, application/x-www-form-urlencoded.
 *   - The access token is sent as `Authorization: <raw token>` — **NO `Bearer` prefix**.
 *     `checkValiadAppUser` matches the raw header string against akt_customer_tbl.app_access_token;
 *     a `Bearer ` prefix would break authentication.
 *   - The token is an opaque, DB-backed bearer (a Firebase JWT the backend never parses/verifies).
 *     We never parse it, never invent refresh/expiry, never derive identity from it client-side.
 *   - Identity is resolved by the backend from the token (AKT-IDOR); we never trust a browser user_id.
 *
 * Endpoints:
 *   api-mobile-login            {phone}                          → send OTP (new or existing)
 *   api-resend-otp              {phone}                          → resend OTP
 *   api-otp-whatsapp            {phone}                          → send the current code on WhatsApp too
 *   api-verify-otp              {phone, otp_code, device_id}     → token OR "Please fill the email."
 *   api-verify-email-phone-otp  {phone, email, device_id}        → token (email-gate completion)
 *   api-get-profile             {user_id}            + raw token  → the token owner's profile
 *   api-logout                  {}                   + raw token  → clears the server-side token
 */

/** A minimal, non-sensitive customer summary the UI may show (never the token/password). */
export interface AuthUser {
  id: number;
  phone: string;
  email: string;
  name: string;
}

type RawJson = Record<string, unknown> & {
  status?: boolean;
  access_token?: unknown;
  data?: { user?: Record<string, unknown> };
  user?: Record<string, unknown>;
  message?: unknown;
  customer_email?: unknown;
};

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

function pickUser(u?: Record<string, unknown>): AuthUser | undefined {
  if (!u || typeof u !== 'object') return undefined;
  const id = Number(u.id);
  return {
    id: Number.isFinite(id) ? id : 0,
    phone: str(u.user_phone ?? u.phone),
    email: str(u.user_email ?? u.email),
    name: str(u.username ?? u.name),
  };
}

/** The JWT may arrive top-level (`access_token`) or mirrored at `data.user.app_access_token`. */
function extractToken(j: RawJson): string | undefined {
  const top = str(j.access_token);
  if (top) return top;
  const mirror = str((j.data?.user as Record<string, unknown> | undefined)?.app_access_token);
  return mirror || undefined;
}

type NetErr = { __networkError: true; status?: number };

/** POST to the shared react-api. Raw token header when provided. No caching. */
async function post(
  path: string,
  body: Record<string, string | undefined>,
  token?: string,
  extra: { signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<RawJson | NetErr> {
  // Safety: never POST a write to a read-only (prod) target by accident.
  if (config.readOnly) {
    throw new Error(`[read-only guard] Blocked auth write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== '') form.append(k, v);
  try {
    const res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        // RAW token — the backend matches the Authorization header verbatim. Never "Bearer".
        ...(token ? { Authorization: token } : {}),
        ...extra.headers,
      },
      body: form.toString(),
      cache: 'no-store',
      signal: extra.signal,
    });
    // AKT-AUTHKEEP (B3, 2026-12-24): a genuine invalid/expired token is signalled by the backend as
    // HTTP 200 with `{status:false}` — `sendJson` never sets a non-200 code, so an auth failure is an
    // app-level body, never an HTTP error. Therefore ANY non-2xx response (429 rate-limit, 5xx, a gateway
    // 502/503/504, a proxy 401) is transport/transient, NOT "your token is dead". Treat it exactly like a
    // thrown fetch — the transient `network` outcome — so the session is PRESERVED and the next read
    // reconciles. Without this, a transient non-2xx fell through to `status !== true` → `reason:'invalid'`
    // → `'expired'` → the customer was logged out mid-checkout on a recoverable blip. This does not weaken
    // auth: a truly dead token still returns 200+status:false and is still cleared.
    if (!res.ok) return { __networkError: true, status: res.status };
    const j = (await res.json().catch(() => ({}))) as RawJson;
    return j && typeof j === 'object' ? j : {};
  } catch {
    return { __networkError: true };
  }
}

function isNetErr(j: RawJson | NetErr): j is NetErr {
  return (j as { __networkError?: true }).__networkError === true;
}

/* --------------------------------- OTP send / resend --------------------------------- */

export interface OtpSendResult {
  ok: boolean;
  message?: string;
  networkError?: boolean;
  /** On success: seconds before resend is offered (L2). Derived from the server's cooldown rules. */
  resendAfterSec?: number;
  /** On a server throttle ("Please wait N seconds…"): the seconds the server demands — it WINS. */
  retryAfterSec?: number;
  /** Only while the backend's switch for "Get code on WhatsApp" is on. */
  whatsapp?: { available: boolean; smsFailed: boolean };
}

/**
 * Map an OTP send/resend reply to the client result. The backend returns no cooldown field, so on
 * success we surface the parity default (RESEND_AFTER_SEC, from the 30 s controller + 60 s rate-limit
 * rules); on a throttle we parse the exact seconds out of the server's own message so it wins.
 */
export function toOtpSendResult(j: RawJson | NetErr): OtpSendResult {
  if (isNetErr(j)) return { ok: false, networkError: true, message: 'Network error. Please try again.' };
  if (j.status === true) return { ok: true, resendAfterSec: RESEND_AFTER_SEC, ...(('sms_failed' in j || 'whatsapp_available' in j) && { whatsapp: { available: j.whatsapp_available === true, smsFailed: j.sms_failed === true } }) };
  const message = str(j.message) || undefined;
  const retryAfterSec = parseResendCooldownSec(message);
  return { ok: false, message, ...(retryAfterSec != null ? { retryAfterSec } : {}) };
}

/** api-mobile-login — send an OTP. NEVER surfaces `customer_email` (account-enumeration oracle). */
export async function requestOtp(phone: string): Promise<OtpSendResult> {
  return toOtpSendResult(await post('api-mobile-login', { phone }));
}

/** api-resend-otp — resend an OTP (same throttle contract as send). */
export async function resendOtp(phone: string): Promise<OtpSendResult> {
  return toOtpSendResult(await post('api-resend-otp', { phone }));
}

const WHATSAPP_OTP = ['sent', 'no_code', 'limit', 'not_on_whatsapp', 'send_failed', 'unavailable'] as const;
export type WhatsAppOtpResult = (typeof WHATSAPP_OTP)[number];

/**
 * api-otp-whatsapp — the current code, also on WhatsApp; never a new code and never an SMS. The backend sees every
 * website request coming from this server, so it gets the visitor's address for its limit per address.
 */
export async function sendOtpOnWhatsApp(phone: string, visitorIp: string | null): Promise<WhatsAppOtpResult> {
  const j = await post('api-otp-whatsapp', { phone }, undefined, {
    signal: AbortSignal.timeout(15_000),
    headers: visitorIp ? { 'X-AKT-Client-IP': visitorIp } : {},
  });
  if (isNetErr(j)) return j.status === 404 ? 'unavailable' : 'send_failed'; // 404: switched off
  if (j.reason === 'already_sent') return 'sent';
  return WHATSAPP_OTP.find((r) => r === j.reason) ?? 'send_failed';
}

/* ------------------------------------- Verify ------------------------------------- */

export type VerifyResult =
  | { kind: 'signed_in'; token: string; user?: AuthUser }
  | { kind: 'email_required' }
  | { kind: 'failed'; message: string };

const EMAIL_REQUIRED = /please fill the email/i;

/** api-verify-otp — validates the OTP backend-side and either returns a token or asks for email. */
export async function verifyOtp(phone: string, otp: string, deviceId: string): Promise<VerifyResult> {
  const j = await post('api-verify-otp', { phone, otp_code: otp, device_id: deviceId });
  if (isNetErr(j)) return { kind: 'failed', message: 'Network error. Please try again.' };
  if (j.status === true) {
    const token = extractToken(j);
    if (token) return { kind: 'signed_in', token, user: pickUser(j.data?.user) };
    return { kind: 'failed', message: 'Login could not be completed. Please try again.' };
  }
  if (EMAIL_REQUIRED.test(str(j.message))) return { kind: 'email_required' };
  return { kind: 'failed', message: str(j.message) || 'Incorrect OTP. Please try again.' };
}

/** api-verify-email-phone-otp — codeless email-gate completion (relies on the backend verify window). */
export async function completeEmail(phone: string, email: string, deviceId: string): Promise<VerifyResult> {
  const j = await post('api-verify-email-phone-otp', { phone, email, device_id: deviceId });
  if (isNetErr(j)) return { kind: 'failed', message: 'Network error. Please try again.' };
  if (j.status === true) {
    const token = extractToken(j);
    if (token) return { kind: 'signed_in', token, user: pickUser(j.data?.user) };
  }
  return { kind: 'failed', message: str(j.message) || 'Could not complete sign-in. Please try again.' };
}

/* --------------------------------- Profile / logout --------------------------------- */

/**
 * The outcome of validating a token against api-get-profile. A DEAD token ('invalid') must be cleared
 * and surfaced as "session expired"; a transport/backend fault ('network') must NOT — an ordinary
 * blip is not an expiry, so the session is kept and the next read reconciles.
 */
export type ProfileResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: 'invalid' | 'network' };

/** Pure classifier of the api-get-profile reply, split out so the invalid/network distinction is unit-tested. */
export function toProfileResult(j: RawJson | NetErr): ProfileResult {
  if (isNetErr(j)) return { ok: false, reason: 'network' };
  const user = j.status === true ? pickUser(j.user) : undefined;
  return user ? { ok: true, user } : { ok: false, reason: 'invalid' };
}

/**
 * api-get-profile — validates the session and returns the token OWNER's profile. `user_id` is
 * required by backend validation but IGNORED (AKT-IDOR binds to the token), so we send a harmless
 * placeholder. Returns a discriminated result (never throws) so a dead token is distinguished from a
 * transient network fault.
 */
export async function getProfile(token: string): Promise<ProfileResult> {
  return toProfileResult(await post('api-get-profile', { user_id: '0' }, token));
}

/** api-logout — the backend blanks the stored token (server-side invalidation). Best-effort. */
export async function logout(token: string): Promise<boolean> {
  const j = await post('api-logout', {}, token);
  if (isNetErr(j)) return false;
  return j.status === true;
}
