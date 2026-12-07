import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AUTH_NOTICE_COOKIE, AUTH_NOTICE_MAX_AGE, readAuthNoticeFromCookieString } from '../auth-notice';

/**
 * L3 — the account-deleted login-notice TRIGGER. Mirrors session-identity-cleanup: the confirm + logout
 * ROUTES run with the REAL `../auth` (so the actual setAuthNotice cookie options are exercised) and the
 * REAL `../auth-notice` parser against an in-memory cookie jar; only the backend deletion call, the
 * backend logout call and the validated session are mocked. So these assert the real Set-Cookie the
 * browser would receive — and prove the notice is raised ONLY on a backend-confirmed deletion.
 */
const jar = new Map<string, string>();
type Op = { op: 'set'; name: string; value: string; opts?: Record<string, unknown> } | { op: 'delete'; name: string };
const ops: Op[] = [];
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string, opts?: Record<string, unknown>) => { jar.set(k, v); ops.push({ op: 'set', name: k, value: v, opts }); },
    delete: (k: string) => { jar.delete(k); ops.push({ op: 'delete', name: k }); },
  }),
}));
vi.mock('../config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false, authCookieName: 'akt_app_token', legacyAuthCookieName: 'akt_v2_auth', apiBase: 'https://t', readOnly: false } }));

// Backend + session mocked; the route's own logic (validation, the deleted-notice decision) stays real.
const backend = { confirm: vi.fn() };
// Hoisted so the (hoisted) vi.mock factory can use the class as a value at setup time.
const { DeletionUnavailableError } = vi.hoisted(() => ({ DeletionUnavailableError: class extends Error {} }));
vi.mock('../account-deletion-api', () => ({
  confirmAccountDeletion: (...a: unknown[]) => backend.confirm(...a),
  DeletionUnavailableError,
}));
vi.mock('../session', () => ({ validatedSession: vi.fn(async () => ({ token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '9000000199' } })) }));
vi.mock('../auth-api', () => ({ logout: vi.fn(async () => true) }));

import { POST as confirmPOST } from '@/app/api/account/deletion/confirm/route';
import { POST as logoutPOST } from '@/app/api/auth/logout/route';

const DELETED = { kind: 'deleted', ref: 'DRF1', state: 'purging', deletedAt: null, authRevoked: true, retained: [] };
const VALID = { deletion_ref: 'DRF1', otp: '123456' };
const confirmReq = (body: unknown) =>
  new NextRequest('http://localhost/api/account/deletion/confirm', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const noticeSet = () => ops.find((o) => o.op === 'set' && o.name === AUTH_NOTICE_COOKIE) as Extract<Op, { op: 'set' }> | undefined;

beforeEach(() => { jar.clear(); ops.length = 0; vi.clearAllMocks(); });
afterEach(() => vi.restoreAllMocks());

describe('confirm route raises the deleted notice ONLY on a confirmed deletion', () => {
  it('a backend-confirmed deletion sets akt_auth_notice=deleted (readable, short-lived, root path)', async () => {
    backend.confirm.mockResolvedValue(DELETED);
    const res = await confirmPOST(confirmReq(VALID));
    expect(await res.json()).toEqual({ ok: true, data: DELETED }); // completion contract unchanged
    const set = noticeSet();
    expect(set?.value).toBe('deleted');
    expect(set?.opts?.httpOnly).toBe(false);         // the client login modal must be able to read it
    expect(set?.opts?.maxAge).toBe(AUTH_NOTICE_MAX_AGE);
    expect(set?.opts?.path).toBe('/');
    expect(set?.opts?.sameSite).toBe('lax');
    expect(jar.get(AUTH_NOTICE_COOKIE)).toBe('deleted');
  });

  // Requirement 2: never on OTP failure, eligibility failure, or an incomplete/failed deletion.
  for (const [label, outcome] of [
    ['a wrong OTP (bad_code)', { kind: 'bad_code', message: 'Incorrect code.' }],
    ['an eligibility block', { kind: 'blocked', reason: 'open_orders', message: 'You have open orders.', orderIds: [] }],
    ['an expired / unknown ref (restart)', { kind: 'restart', message: 'That request expired.' }],
  ] as const) {
    it(`does NOT set the notice on ${label}`, async () => {
      backend.confirm.mockResolvedValue(outcome);
      const res = await confirmPOST(confirmReq(VALID));
      expect((await res.json()).data.kind).toBe(outcome.kind); // the business answer still flows through
      expect(noticeSet()).toBeUndefined();
      expect(jar.has(AUTH_NOTICE_COOKIE)).toBe(false);
    });
  }

  it('does NOT set the notice on a transport / unmodelled fault (502)', async () => {
    backend.confirm.mockRejectedValue(new DeletionUnavailableError('backend down'));
    const res = await confirmPOST(confirmReq(VALID));
    expect(res.status).toBe(502);
    expect(jar.has(AUTH_NOTICE_COOKIE)).toBe(false);
  });

  it('does NOT reach the backend or set the notice when the body is invalid (422)', async () => {
    const res = await confirmPOST(confirmReq({ deletion_ref: '', otp: 'not-a-code' }));
    expect(res.status).toBe(422);
    expect(backend.confirm).not.toHaveBeenCalled();
    expect(jar.has(AUTH_NOTICE_COOKIE)).toBe(false);
  });

  it('only ever raises the deleted reason — never masquerades as an expired-session notice', async () => {
    backend.confirm.mockResolvedValue(DELETED);
    await confirmPOST(confirmReq(VALID));
    expect(jar.get(AUTH_NOTICE_COOKIE)).toBe('deleted'); // expiry stays a session-resolution concern
  });
});

describe('ordinary logout never produces a deleted notice (requirement 6)', () => {
  it('logout clears the auth token but sets NO akt_auth_notice', async () => {
    jar.set('akt_app_token', 'TKN');
    await logoutPOST();
    expect(jar.has('akt_app_token')).toBe(false);     // real clearAuthToken ran
    expect(ops.some((o) => o.op === 'set' && o.name === AUTH_NOTICE_COOKIE)).toBe(false);
    expect(jar.has(AUTH_NOTICE_COOKIE)).toBe(false);  // no notice of any kind
  });
});

describe('the deleted notice is consumed once (the mechanism the modal uses)', () => {
  it('the parser yields the reason once; after the client expires the cookie, a re-read is null', async () => {
    backend.confirm.mockResolvedValue(DELETED);
    await confirmPOST(confirmReq(VALID));
    const carried = `akt_device=w_guest; ${AUTH_NOTICE_COOKIE}=${jar.get(AUTH_NOTICE_COOKIE)}`;
    expect(readAuthNoticeFromCookieString(carried)).toBe('deleted'); // modal reads it on open
    // the modal then sets Max-Age=0; the cookie is gone on the next read:
    expect(readAuthNoticeFromCookieString('akt_device=w_guest')).toBeNull();
  });
});
