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
import type { WalletTxn } from '@/lib/wallet-domain';

const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => { h.cart = { mode: 'guest', ready: true }; h.openLogin.mockClear(); try { localStorage.clear(); } catch { /* storage blocked */ } });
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

/**
 * ab08 §4/§5 — a top-up credit is PENDING (status=0) until the backend verify settles it. The recurring
 * incident was that a fresh mount (browser refresh / navigate-away-return / reopen, or a poll that
 * expired and was dismissed) showed ₹0 with no indication a top-up was in flight. These pin the recovery:
 * the pending row already on the history page drives a pending indicator + a resumed poll, and a
 * backend-confirmed PAID raises the success popup. Pending money is NEVER shown as spendable.
 */
describe('WalletScreen — recovers an in-flight top-up on (re)mount and pops success (ab08 §4/§5)', () => {
  const pendingRow = (over: Partial<WalletTxn> = {}): WalletTxn => ({
    id: '16391', direction: 'credit', amount: 500, status: 'pending', label: 'Pending',
    remarks: 'Add Money By App', reference: 'AKTW-1798016838-227576-abc', orderId: null,
    createdAt: new Date().toISOString(), ...over,
  });

  it('a recent PENDING top-up (still unconfirmed) shows the pending indicator with its amount + reference', async () => {
    h.cart = { mode: 'server', ready: true };
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/wallet/balance')) return res(200, { ok: true, data: { available_paise: 0 } }); // not yet spendable
      if (url.includes('/api/wallet/history')) return res(200, { ok: true, data: { transactions: [pendingRow()], has_more: false } });
      if (url.includes('/api/wallet/topup/status')) return res(200, { ok: true, data: { outcome: 'pending', order_status: 'ACTIVE' } });
      return res(200, { ok: true, data: {} });
    });
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    render(<WalletScreen />);

    // Recovered with NO user action: the pending indicator shows the amount + the reference, while the
    // available balance stays ₹0 (pending money is never shown as spendable).
    expect(await screen.findByTestId('topup-pending-amount')).toHaveTextContent('500');
    expect(screen.getByTestId('topup-pending-ref')).toHaveTextContent('AKTW-1798016838-227576-abc');
    expect(screen.queryByTestId('wallet-recharge-success')).toBeNull();
    // Verification went through the ownership-gated status route (not an SDK/redirect signal).
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/wallet/topup/status', expect.objectContaining({ method: 'POST' })));
  });

  it('a recovered top-up that the backend confirms PAID raises the success popup with the amount', async () => {
    h.cart = { mode: 'server', ready: true };
    let balancePaise = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/api/wallet/balance')) return res(200, { ok: true, data: { available_paise: balancePaise } });
      if (url.includes('/api/wallet/history')) return res(200, { ok: true, data: { transactions: [pendingRow()], has_more: false } });
      if (url.includes('/api/wallet/topup/status')) { balancePaise = 50000; return res(200, { ok: true, data: { outcome: 'paid', order_status: 'PAID' } }); }
      return res(200, { ok: true, data: {} });
    }) as unknown as typeof fetch);

    render(<WalletScreen />);

    expect(await screen.findByTestId('wallet-recharge-success')).toBeInTheDocument();
    expect(screen.getByTestId('wallet-recharge-message')).toHaveTextContent('500');
  });

  it('a SETTLED history (no pending top-up) shows no pending state and no popup', async () => {
    h.cart = { mode: 'server', ready: true };
    const settled = pendingRow({ status: 'successful', label: 'Successful' });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/api/wallet/balance')) return res(200, { ok: true, data: { available_paise: 50000 } });
      if (url.includes('/api/wallet/history')) return res(200, { ok: true, data: { transactions: [settled], has_more: false } });
      return res(200, { ok: true, data: {} });
    }) as unknown as typeof fetch);

    render(<WalletScreen />);

    expect(await screen.findByText(/available balance/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('topup-pending')).toBeNull());
    expect(screen.queryByTestId('wallet-recharge-success')).toBeNull();
  });

  it('a STALE pending top-up (older than the resume window) is left as history, never auto-resumed', async () => {
    h.cart = { mode: 'server', ready: true };
    const stale = pendingRow({ createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() });
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/wallet/balance')) return res(200, { ok: true, data: { available_paise: 0 } });
      if (url.includes('/api/wallet/history')) return res(200, { ok: true, data: { transactions: [stale], has_more: false } });
      if (url.includes('/api/wallet/topup/status')) return res(200, { ok: true, data: { outcome: 'paid', order_status: 'PAID' } });
      return res(200, { ok: true, data: {} });
    });
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    render(<WalletScreen />);

    expect(await screen.findByText(/available balance/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('topup-pending')).toBeNull());
    expect(fetchMock).not.toHaveBeenCalledWith('/api/wallet/topup/status', expect.anything());
  });
});
