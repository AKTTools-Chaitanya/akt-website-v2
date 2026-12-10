import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

/**
 * AKT-V2-P1-04 — account surfaces must trust the LIVE server session, not the cart's `mode`.
 *
 * The reported bug: after signing in on another screen (or returning via a cached page), the cart's
 * login `mode` could still read 'guest', and the Wallet gated purely on `mode === 'server'`, so it
 * showed "Sign in to see your wallet balance and add money." on a VALID session. The fix always calls
 * the authed endpoint and lets its 401 be the only guest signal. These tests pin that: a stale
 * `mode: 'guest'` with a 200 endpoint shows the wallet; a real 401 shows the sign-in prompt.
 */

const h = vi.hoisted(() => ({ cart: { mode: 'guest' as 'guest' | 'server' | 'loading', ready: true }, openLogin: vi.fn() }));
vi.mock('@/lib/cart', () => ({ useCart: () => h.cart }));
vi.mock('@/lib/auth-modal', () => ({ useAuthModal: () => ({ openLogin: h.openLogin }) }));
vi.mock('@/lib/cashfree-web', () => ({ launchCashfreeCheckout: vi.fn(), cashfreeMode: () => 'sandbox' }));

import { WalletScreen } from '../WalletScreen';

const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => { h.cart = { mode: 'guest', ready: true }; h.openLogin.mockClear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('WalletScreen — trusts the live session, not the stale cart mode (AKT-V2-P1-04)', () => {
  it('a STALE mode:"guest" with an authed endpoint shows the wallet, not the Sign-in prompt', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/wallet/balance')) return res(200, { ok: true, data: { available_paise: 100000 } });
      if (url.includes('/api/wallet/history')) return res(200, { ok: true, data: { transactions: [], has_more: false } });
      return res(200, { ok: true, data: {} });
    });
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    render(<WalletScreen />);

    // The endpoint IS attempted even though mode is a stale 'guest' (the crux of the fix).
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/wallet/balance'), expect.anything()));
    // Authed content renders; the misleading sign-in prompt never appears.
    expect(await screen.findByText(/available balance/i)).toBeInTheDocument();
    expect(screen.queryByText(/sign in to see your wallet balance/i)).toBeNull();
  });

  it('a real 401 (true guest) still shows the Sign-in prompt', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(401, { ok: false })) as unknown as typeof fetch);

    render(<WalletScreen />);

    expect(await screen.findByText(/sign in to see your wallet balance/i)).toBeInTheDocument();
  });

  it('mode:"server" still works (no regression for the already-signed-in path)', async () => {
    h.cart = { mode: 'server', ready: true };
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('/api/wallet/history')
        ? res(200, { ok: true, data: { transactions: [], has_more: false } })
        : res(200, { ok: true, data: { available_paise: 50000 } })) as unknown as typeof fetch);

    render(<WalletScreen />);

    expect(await screen.findByText(/available balance/i)).toBeInTheDocument();
  });
});
