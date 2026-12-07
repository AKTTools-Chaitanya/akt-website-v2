import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Integration test for the F7 stale-session cleanup: validatedSession() uses the REAL `../auth` and
 * REAL `../checkout-identity` against an in-memory cookie store, so it exercises the ACTUAL cookie
 * deletion options (path/maxAge) — not a path-agnostic mock. Only `getProfile` (the backend call)
 * is mocked.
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
vi.mock('../config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false, authCookieName: 'akt_app_token', legacyAuthCookieName: 'akt_v2_auth' } }));

const backend = { getProfile: vi.fn() };
vi.mock('../auth-api', () => ({ getProfile: (...a: unknown[]) => backend.getProfile(...a) }));

import { validatedSession } from '../session';
import { writeIdentity, readIdentity } from '../checkout-identity';

const UID = '227263';
const IDENTITY_COOKIE = 'akt_checkout_identity';

function seed() {
  jar.clear(); ops.length = 0;
  jar.set('akt_app_token', 'TKN');                 // a (soon-to-be-stale) auth token
  jar.set('akt_device', 'w_guestdevice');          // the guest cart cookie — must survive
  writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1', walletAmount: 500 }, UID); // a signed identity
  ops.length = 0;                                  // ignore the seed writes; observe only validatedSession's effects
}

beforeEach(seed);
afterEach(() => vi.clearAllMocks());

describe('validatedSession F7 cleanup (real auth + real checkout-identity)', () => {
  it('stale token → clears BOTH auth and checkout identity; identity deletion uses path "/" + maxAge 0', async () => {
    backend.getProfile.mockResolvedValue({ ok: false, reason: 'invalid' }); // backend rejects the token (dead)
    expect(await validatedSession()).toBeNull();

    // auth cookie cleared
    expect(jar.has('akt_app_token')).toBe(false);
    expect(ops).toContainEqual({ op: 'delete', name: 'akt_app_token' });

    // L3: a dead token raises the one-shot "expired" notice cookie for the login modal
    expect(jar.get('akt_auth_notice')).toBe('expired');
    expect(ops.some((o) => o.op === 'set' && o.name === 'akt_auth_notice' && o.value === 'expired')).toBe(true);

    // checkout identity cleared with the EXISTING root path + immediate expiry
    const del = ops.find((o) => o.op === 'set' && o.name === IDENTITY_COOKIE) as Extract<Op, { op: 'set' }> | undefined;
    expect(del).toBeDefined();
    expect(del!.value).toBe('');
    expect(del!.opts?.path).toBe('/');
    expect(del!.opts?.maxAge).toBe(0);
    expect(del!.opts?.httpOnly).toBe(true);
    expect(readIdentity(UID)).toBeNull();

    // guest device cookie untouched
    expect(jar.get('akt_device')).toBe('w_guestdevice');
    expect(ops.some((o) => o.name === 'akt_device')).toBe(false);
  });

  it('valid session → checkout identity is preserved (not cleared)', async () => {
    backend.getProfile.mockResolvedValue({ ok: true, user: { id: 227263, name: 'E', email: 'e@x.com', phone: '9000000199' } });
    const s = await validatedSession();
    expect(s).toMatchObject({ token: 'TKN' });
    expect(jar.has('akt_auth_notice')).toBe(false); // a valid session raises no notice
    expect(readIdentity(UID)?.orderId).toBe('O1');                       // still there
    expect(ops.some((o) => o.name === IDENTITY_COOKIE)).toBe(false);      // no identity write/delete
    expect(ops.some((o) => o.name === 'akt_app_token' && o.op === 'delete')).toBe(false);
  });

  it('no token (guest browsing) → nothing is cleared', async () => {
    jar.delete('akt_app_token'); ops.length = 0;
    expect(await validatedSession()).toBeNull();
    expect(readIdentity(UID)?.orderId).toBe('O1');   // identity untouched
    expect(jar.get('akt_device')).toBe('w_guestdevice');
    expect(ops.length).toBe(0);                      // no cookie mutations at all
  });
});
