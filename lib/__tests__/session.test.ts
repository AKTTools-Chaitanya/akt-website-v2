import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../auth', () => ({ getAuthToken: vi.fn(), clearAuthToken: vi.fn() }));
vi.mock('../auth-api', () => ({ getProfile: vi.fn() }));
vi.mock('../checkout-identity', () => ({ clearIdentity: vi.fn() }));

import { validatedSession, sessionToken } from '../session';
import * as auth from '../auth';
import * as api from '../auth-api';
import * as identity from '../checkout-identity';

const getAuthToken = auth.getAuthToken as unknown as ReturnType<typeof vi.fn>;
const clearAuthToken = auth.clearAuthToken as unknown as ReturnType<typeof vi.fn>;
const getProfile = api.getProfile as unknown as ReturnType<typeof vi.fn>;
const clearIdentity = identity.clearIdentity as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe('validatedSession', () => {
  it('returns null and never calls the backend when there is no cookie', async () => {
    getAuthToken.mockReturnValue(undefined);
    expect(await validatedSession()).toBeNull();
    expect(getProfile).not.toHaveBeenCalled();
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(clearIdentity).not.toHaveBeenCalled(); // guest browsing never clears the checkout identity
  });

  it('returns {token,user} when the token validates against the backend', async () => {
    getAuthToken.mockReturnValue('tok');
    getProfile.mockResolvedValue({ id: 7, name: 'E', email: 'e@x.com', phone: '9000000199' });
    const s = await validatedSession();
    expect(s).toMatchObject({ token: 'tok', user: { id: 7, email: 'e@x.com' } });
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(clearIdentity).not.toHaveBeenCalled(); // a valid session must NOT clear the checkout identity
  });

  it('CLEARS a stale cookie AND the checkout identity, returns null (no silent guest success)', async () => {
    getAuthToken.mockReturnValue('stale');
    getProfile.mockResolvedValue(null);
    expect(await validatedSession()).toBeNull();
    expect(clearAuthToken).toHaveBeenCalledTimes(1);
    expect(clearIdentity).toHaveBeenCalledTimes(1); // F7: stale session drops the bound checkout identity too
  });

  it('sessionToken returns the raw cookie token for mutation forwarding', () => {
    getAuthToken.mockReturnValue('tok');
    expect(sessionToken()).toBe('tok');
  });
});
