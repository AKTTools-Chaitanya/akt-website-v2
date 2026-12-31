import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../auth', () => ({ getAuthToken: vi.fn(), clearAuthToken: vi.fn(), setAuthNotice: vi.fn() }));
vi.mock('../auth-api', () => ({ getProfile: vi.fn() }));
vi.mock('../checkout-identity', () => ({ clearIdentity: vi.fn() }));

import { validatedSession, resolveSession, sessionStateFrom, sessionToken } from '../session';
import * as auth from '../auth';
import * as api from '../auth-api';
import * as identity from '../checkout-identity';

const getAuthToken = auth.getAuthToken as unknown as ReturnType<typeof vi.fn>;
const clearAuthToken = auth.clearAuthToken as unknown as ReturnType<typeof vi.fn>;
const setAuthNotice = auth.setAuthNotice as unknown as ReturnType<typeof vi.fn>;
const getProfile = api.getProfile as unknown as ReturnType<typeof vi.fn>;
const clearIdentity = identity.clearIdentity as unknown as ReturnType<typeof vi.fn>;

const USER = { id: 7, name: 'E', email: 'e@x.com', phone: '9000000199' };

beforeEach(() => vi.clearAllMocks());

describe('sessionStateFrom (pure decision)', () => {
  it('no token → guest', () => {
    expect(sessionStateFrom(undefined, null)).toEqual({ state: 'guest' });
  });
  it('ok profile → auth with token + user', () => {
    expect(sessionStateFrom('tok', { ok: true, user: USER })).toEqual({ state: 'auth', session: { token: 'tok', user: USER } });
  });
  it('invalid token → expired', () => {
    expect(sessionStateFrom('tok', { ok: false, reason: 'invalid' })).toEqual({ state: 'expired' });
  });
  it('network fault → network, NOT expired (a blip is not an expiry)', () => {
    expect(sessionStateFrom('tok', { ok: false, reason: 'network' })).toEqual({ state: 'network' });
  });
});

describe('validatedSession / resolveSession', () => {
  it('returns null and never calls the backend when there is no cookie', async () => {
    getAuthToken.mockReturnValue(undefined);
    expect(await validatedSession()).toBeNull();
    expect(getProfile).not.toHaveBeenCalled();
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(clearIdentity).not.toHaveBeenCalled(); // guest browsing never clears the checkout identity
    expect(setAuthNotice).not.toHaveBeenCalled();
  });

  it('returns {token,user} when the token validates; nothing cleared, no notice', async () => {
    getAuthToken.mockReturnValue('tok');
    getProfile.mockResolvedValue({ ok: true, user: USER });
    const s = await validatedSession();
    expect(s).toMatchObject({ token: 'tok', user: { id: 7, email: 'e@x.com' } });
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(clearIdentity).not.toHaveBeenCalled();
    expect(setAuthNotice).not.toHaveBeenCalled();
  });

  it('DEAD token (invalid) → clears auth + checkout identity, raises the "expired" notice, returns null', async () => {
    getAuthToken.mockReturnValue('stale');
    getProfile.mockResolvedValue({ ok: false, reason: 'invalid' });
    expect(await validatedSession()).toBeNull();
    expect(clearAuthToken).toHaveBeenCalledTimes(1);
    expect(clearIdentity).toHaveBeenCalledTimes(1); // F7: a stale session drops the bound checkout identity
    expect(setAuthNotice).toHaveBeenCalledWith('expired');
  });

  it('DEAD token while a page is drawn (cookie writes throw) → null, no crash', async () => {
    getAuthToken.mockReturnValue('stale');
    getProfile.mockResolvedValue({ ok: false, reason: 'invalid' });
    clearAuthToken.mockImplementationOnce(() => { throw new Error('Cookies can only be modified in a Server Action or Route Handler.'); });
    expect(await resolveSession()).toEqual({ state: 'expired' });
    expect(setAuthNotice).not.toHaveBeenCalled(); // left for the next API call, which can write cookies
  });

  it('NETWORK fault → returns null for THIS read but NEVER clears the token/identity or claims expiry', async () => {
    getAuthToken.mockReturnValue('tok');
    getProfile.mockResolvedValue({ ok: false, reason: 'network' });
    expect(await resolveSession()).toEqual({ state: 'network' });
    expect(await validatedSession()).toBeNull();
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(clearIdentity).not.toHaveBeenCalled();
    expect(setAuthNotice).not.toHaveBeenCalled();
  });

  it('sessionToken returns the raw cookie token for mutation forwarding', () => {
    getAuthToken.mockReturnValue('tok');
    expect(sessionToken()).toBe('tok');
  });
});
