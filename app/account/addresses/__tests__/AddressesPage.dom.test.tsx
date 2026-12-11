import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

/**
 * AKT-V2-P1-08 — a backend failure must NOT render the empty state.
 *
 * The bug: the Addresses page `load()` had no try/catch and no error branch. On a 5xx (r.ok false,
 * not 401) it skipped setAddresses and fell through to `showEmpty` → "No saved addresses" + Add; on a
 * network failure it threw and left the skeleton forever. Either way a customer whose addresses merely
 * failed to load was told they have none (and invited to re-enter them). The fix adds a distinct
 * error/offline state with Retry, and only a 401 means guest. New App parity (AddressesScreen: error/
 * offline branch BEFORE empty — "an empty list IS an answer; only the absence of one is a stall").
 */

const h = vi.hoisted(() => ({ cart: { mode: 'server' as 'guest' | 'server' | 'loading', ready: true }, openLogin: vi.fn() }));
vi.mock('@/lib/cart', () => ({ useCart: () => h.cart }));
vi.mock('@/lib/auth-modal', () => ({ useAuthModal: () => ({ openLogin: h.openLogin }) }));
vi.mock('@/lib/mobile-header', () => ({ SetMobileTitle: () => null }));
vi.mock('next/image', () => ({ default: () => null }));

import AddressesPage from '../page';

const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => { h.cart = { mode: 'server', ready: true }; h.openLogin.mockClear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('AddressesPage — a load failure is an error, not "no addresses" (AKT-V2-P1-08)', () => {
  it('a 5xx shows the error+retry state, NOT the empty "No saved addresses" state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(500, { ok: false })) as unknown as typeof fetch);
    render(<AddressesPage />);
    expect(await screen.findByText(/load your addresses/i)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByText(/no saved addresses/i)).not.toBeInTheDocument();
  });

  it('a network rejection (offline) shows the error state, NOT an endless skeleton', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch);
    render(<AddressesPage />);
    expect(await screen.findByText(/load your addresses/i)).toBeInTheDocument();
    expect(screen.queryByText(/no saved addresses/i)).not.toBeInTheDocument();
  });

  it('a genuine empty result (200, []) DOES show "No saved addresses"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(200, { ok: true, data: { addresses: [] } })) as unknown as typeof fetch);
    render(<AddressesPage />);
    expect(await screen.findByText(/no saved addresses/i)).toBeInTheDocument();
    expect(screen.queryByText(/load your addresses/i)).not.toBeInTheDocument();
  });

  it('a 401 shows the Sign-in prompt, not the error or empty state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(401, { ok: false })) as unknown as typeof fetch);
    render(<AddressesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument());
    expect(screen.queryByText(/no saved addresses/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/load your addresses/i)).not.toBeInTheDocument();
  });
});
