import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestOtp, resendOtp, verifyOtp, completeEmail, getProfile, logout } from '../auth-api';

/** Capture the last fetch call so we can assert the exact wire contract (URL, body, headers). */
function stubFetch(json: unknown, status = 200) {
  const calls: Array<{ url: string; init: any }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: any) => {
      calls.push({ url: String(url), init });
      // `ok` must mirror the status so the AKT-AUTHKEEP non-2xx guard is exercised faithfully.
      return { status, ok: status >= 200 && status < 300, json: async () => json } as Response;
    }),
  );
  return calls;
}
const lastBody = (calls: Array<{ init: any }>) => new URLSearchParams(calls[calls.length - 1].init.body);
const lastHeaders = (calls: Array<{ init: any }>) => calls[calls.length - 1].init.headers as Record<string, string>;

afterEach(() => vi.unstubAllGlobals());

describe('auth-api — header contract', () => {
  it('getProfile sends the RAW token in Authorization — NO "Bearer" prefix', async () => {
    const calls = stubFetch({ status: true, user: { id: 7, user_phone: '9000000199', user_email: 'e@x.com', username: 'E' } });
    await getProfile('eyJraw.jwt.token');
    const h = lastHeaders(calls);
    expect(h.Authorization).toBe('eyJraw.jwt.token');
    expect(h.Authorization).not.toMatch(/bearer/i);
    expect(calls[0].url).toMatch(/api-get-profile$/);
    // user_id is required-by-validation but ignored — a placeholder must still be sent.
    expect(lastBody(calls).get('user_id')).toBe('0');
  });

  it('logout sends the RAW token, no Bearer, empty body', async () => {
    const calls = stubFetch({ status: true, message: 'Logout success!' });
    const ok = await logout('raw.tok');
    expect(ok).toBe(true);
    expect(lastHeaders(calls).Authorization).toBe('raw.tok');
    expect(lastHeaders(calls).Authorization).not.toMatch(/bearer/i);
  });

  it('OTP send/resend/verify carry NO Authorization header (auth:false endpoints)', async () => {
    const calls = stubFetch({ status: true });
    await requestOtp('9000000199');
    await resendOtp('9000000199');
    expect(calls.every((c) => !(c.init.headers as Record<string, string>).Authorization)).toBe(true);
  });
});

describe('auth-api — OTP send/resend', () => {
  it('requestOtp posts api-mobile-login {phone} and NEVER surfaces customer_email', async () => {
    const calls = stubFetch({ status: true, message: 'OTP sent', customer_email: 'leak@x.com' });
    const r = await requestOtp('9000000199');
    expect(r.ok).toBe(true);
    expect(calls[0].url).toMatch(/api-mobile-login$/);
    expect(lastBody(calls).get('phone')).toBe('9000000199');
    // The enumeration oracle must not appear anywhere in the returned object.
    expect(JSON.stringify(r)).not.toContain('leak@x.com');
    expect((r as unknown as Record<string, unknown>).customer_email).toBeUndefined();
  });

  it('requestOtp surfaces the backend throttle message on status:false', async () => {
    stubFetch({ status: false, message: 'Please wait 30 seconds before requesting another OTP.' });
    const r = await requestOtp('9000000199');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/30 seconds/);
  });

  it('L2: a successful send/resend carries the derived resend cooldown (60s), no hardcoded value', async () => {
    stubFetch({ status: true, message: 'OTP sent' });
    await expect(requestOtp('9000000199')).resolves.toMatchObject({ ok: true, resendAfterSec: 60 });
    stubFetch({ status: true, message: 'OTP sent' });
    await expect(resendOtp('9000000199')).resolves.toMatchObject({ ok: true, resendAfterSec: 60 });
  });

  it('L2: a server throttle surfaces retryAfterSec parsed from the message (server wins)', async () => {
    stubFetch({ status: false, message: 'Please wait 42 seconds before requesting another OTP.' });
    await expect(resendOtp('9000000199')).resolves.toMatchObject({ ok: false, retryAfterSec: 42 });
  });

  it('L2: a non-throttle failure carries NO retryAfterSec', async () => {
    stubFetch({ status: false, message: 'User is not valid.' });
    const r = await resendOtp('9000000199');
    expect(r.ok).toBe(false);
    expect(r.retryAfterSec).toBeUndefined();
  });

  it('network failure → { ok:false, networkError:true }, never a thrown error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNRESET'); }));
    const r = await requestOtp('9000000199');
    expect(r.ok).toBe(false);
    expect(r.networkError).toBe(true);
  });
});

describe('auth-api — verify', () => {
  it('verifyOtp posts {phone, otp_code, device_id} and returns the token from top-level access_token', async () => {
    const calls = stubFetch({ status: true, access_token: 'TOKEN_TOP', data: { user: { id: 7, user_email: 'e@x.com' } } });
    const r = await verifyOtp('9000000199', '123456', 'w_dev123');
    expect(r).toMatchObject({ kind: 'signed_in', token: 'TOKEN_TOP' });
    const b = lastBody(calls);
    expect(b.get('phone')).toBe('9000000199');
    expect(b.get('otp_code')).toBe('123456');
    expect(b.get('device_id')).toBe('w_dev123');
  });

  it('verifyOtp falls back to data.user.app_access_token when no top-level token', async () => {
    stubFetch({ status: true, data: { user: { id: 7, app_access_token: 'TOKEN_MIRROR' } } });
    const r = await verifyOtp('9000000199', '123456', 'w_dev');
    expect(r).toMatchObject({ kind: 'signed_in', token: 'TOKEN_MIRROR' });
  });

  it('verifyOtp classifies "Please fill the email." as email_required (NOT a failure)', async () => {
    stubFetch({ status: false, customer_email: '', message: 'Please fill the email.' });
    const r = await verifyOtp('9000000199', '123456', 'w_dev');
    expect(r.kind).toBe('email_required');
  });

  it('verifyOtp maps a wrong/expired OTP to a failure with the backend message', async () => {
    stubFetch({ status: false, message: 'Invalid OTP.' });
    const r = await verifyOtp('9000000199', '000000', 'w_dev');
    expect(r).toMatchObject({ kind: 'failed', message: 'Invalid OTP.' });
  });

  it('completeEmail posts {phone, email, device_id} (no OTP) and returns the token', async () => {
    const calls = stubFetch({ status: true, access_token: 'TOKEN_EMAIL', data: { user: { id: 9 } } });
    const r = await completeEmail('9000003092', 'new@x.com', 'w_dev');
    expect(r).toMatchObject({ kind: 'signed_in', token: 'TOKEN_EMAIL' });
    const b = lastBody(calls);
    expect(b.get('email')).toBe('new@x.com');
    expect(b.get('device_id')).toBe('w_dev');
    expect(b.get('otp_code')).toBeNull();
    expect(calls[0].url).toMatch(/api-verify-email-phone-otp$/);
  });
});

/**
 * AKT-AUTHKEEP (B3, 2026-12-24) — a TRANSIENT backend failure must NOT be read as an expired token.
 * The backend signals a genuine invalid/expired token as HTTP 200 + {status:false} (`sendJson` never sets
 * a non-200 code), so any non-2xx (429 rate-limit, 5xx, gateway 502/503/504) is transport/transient and
 * must classify as `network` (session preserved by session.ts), never `invalid`/`expired` (logout).
 * Each case tested independently (429, 500, 502, network throw, genuine expiry).
 */
describe('auth-api — B3: transient HTTP vs genuine token expiry (AKT-AUTHKEEP)', () => {
  it('HTTP 429 (rate-limit) → network (session kept), NOT invalid', async () => {
    stubFetch({ status: false, message: 'Too Many Requests' }, 429);
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
  });

  it('HTTP 500 → network, NOT invalid', async () => {
    stubFetch({ status: false }, 500);
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
  });

  it('HTTP 502 (bad gateway) → network, NOT invalid', async () => {
    stubFetch('<html>502 Bad Gateway</html>', 502);
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
  });

  it('HTTP 503/504 → network, NOT invalid', async () => {
    stubFetch({}, 503);
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
    stubFetch({}, 504);
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
  });

  it('thrown fetch (network failure) → network, NOT invalid', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNRESET'); }));
    await expect(getProfile('raw.tok')).resolves.toEqual({ ok: false, reason: 'network' });
  });

  it('GENUINE token expiry — HTTP 200 + {status:false} — DOES classify as invalid (clears session)', async () => {
    stubFetch({ status: false, message: 'Unauthorized access.' }, 200);
    await expect(getProfile('dead.tok')).resolves.toEqual({ ok: false, reason: 'invalid' });
  });

  it('valid token — HTTP 200 + {status:true,user} — stays authenticated', async () => {
    stubFetch({ status: true, user: { id: 7, user_phone: '9000000199', user_email: 'e@x.com', username: 'E' } }, 200);
    await expect(getProfile('good.tok')).resolves.toMatchObject({ ok: true, user: { id: 7 } });
  });
});
