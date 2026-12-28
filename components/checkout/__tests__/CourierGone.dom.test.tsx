import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/** AKT-COURIERGONE on the real checkout page, with the server's answers played by a stub. */
const cart = { count: 1, cart_hash: 'H1', totals: { savings_paise: 0, grand_paise: 90000 }, items: [], unavailable: [] };
const refresh = vi.fn(async () => {});
vi.mock('@/lib/cart', () => ({ useCart: () => ({ mode: 'server', ready: true, summary: cart, refresh }) }));
const auth = { open: false, openLogin: () => {} };
vi.mock('@/lib/auth-modal', () => ({ useAuthModal: () => auth }));
const launch = vi.fn((..._: unknown[]) => new Promise(() => {}));
vi.mock('@/lib/cashfree-web', async (o) => ({ ...(await o<object>()), launchCashfreeCheckout: (...a: unknown[]) => launch(...a) }));

import CheckoutPage from '@/app/checkout/page';

type Opt = { id: string; name: string; rate_paise: number; eta: string };
const D: Opt = { id: 'standard:Delhivery', name: 'Delhivery', rate_paise: 6000, eta: '4' };
const B: Opt = { id: 'standard:Borzo Shipping Service', name: 'Borzo Shipping Service', rate_paise: 16000, eta: '' };
const GONE = 'Borzo Shipping Service is not available right now. Please choose another delivery option.';
let list: Opt[]; let refuse: boolean; let summaryDown: boolean; let outstanding: unknown; let asked: string[]; let placed: Record<string, unknown>[];
const placedOk = { ok: true, data: { order_id: 'O1', status: 'ACTIVE', payable: { amount_paise: 96000, currency: 'INR' }, payment: { provider: 'cashfree', session_id: 'S1', pending: true } } };

function summary(url: string) {
  const q = new URL(url, 'http://x').searchParams;
  const o = list.find((x) => x.id === q.get('shipping_method')) ?? list[0] ?? null; // the server's own default
  const ship = o?.rate_paise ?? 0;
  return { ok: true, data: {
    changed: false, ready: list.length > 0, reasons: list.length ? [] : ['no_delivery'], resumable: false, cart_hash: 'H1', items: [], unavailable: [],
    address: { id: 5 }, shipping: o, shipping_options: list, gst: { company: '', number: '', valid: true },
    wallet: { available_paise: 5000, enabled: false, applied_paise: q.get('use_wallet') ? 5000 : 0, online_paise: 90000 + ship - (q.get('use_wallet') ? 5000 : 0), combined_enabled: false, held_paise: 0, outstanding: false },
    mov: { required_paise: 0, met: true, shortfall_paise: 0 },
    totals: { subtotal_paise: 90000, discount_paise: 0, shipping_paise: ship, tax_paise: 0, grand_paise: 90000 + ship },
    display: { subtotal: 900, discount: 0, shipping: ship / 100, tax: 0, grand: 900 + ship / 100 },
  } };
}
beforeEach(() => {
  list = [D, B]; refuse = false; summaryDown = false; outstanding = null; asked = []; placed = []; launch.mockClear(); sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (u.startsWith('/api/checkout/summary')) { asked.push(u); return json(summaryDown ? { ok: false } : summary(u)); }
    if (u.startsWith('/api/checkout/place')) {
      const b = JSON.parse(String(init!.body)); placed.push(b);
      return !refuse && list.some((o) => o.id === b.shipping_method) ? json(placedOk) : json({ ok: false, code: 'courier_unavailable', message: 'x' }, 409);
    }
    if (u === '/api/addresses') return json({ ok: true, data: { addresses: [{ id: 5, name: 'T', address1: 'a', address2: '', city: 'Delhi', state: 'Delhi', pincode: '110001', is_default: true }] } });
    if (u === '/api/checkout/outstanding') return json({ ok: true, data: outstanding });
    return json({ ok: false });
  }));
});
const button = (name: string | RegExp) => screen.getAllByRole('button', { name })[0]!; // the phone and desktop trees are both in the page
const pick = (name: RegExp) => fireEvent.click(within(screen.getByRole('radiogroup')).getByRole('radio', { name }));
const chooseBorzo = async () => {
  await waitFor(() => button('Select delivery option'));
  fireEvent.click(button('Select delivery option')); pick(/Borzo/);
  await waitFor(() => expect(asked.at(-1)).toContain('Borzo'));
  await waitFor(() => button('Place order'));
};

describe('checkout: the chosen courier is gone', () => {
  it('at Place order: no payment, says so, opens the fresh list, and one tap continues; wallet stays on', async () => {
    render(<CheckoutPage />);
    await chooseBorzo();
    fireEvent.click(screen.getAllByRole('switch', { name: 'Use wallet balance' })[0]!);
    await waitFor(() => expect(asked.at(-1)).toContain('use_wallet=1'));
    list = [D];
    fireEvent.click(button('Place order'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('alert')).toHaveTextContent(GONE);
    expect(within(sheet).getAllByRole('radio')).toHaveLength(1); // never the old list
    expect(within(sheet).queryByRole('radio', { checked: true })).toBeNull();
    expect(launch).not.toHaveBeenCalled();
    await waitFor(() => expect(within(sheet).getByRole('radio')).toBeEnabled());
    pick(/Delhivery/);
    await waitFor(() => button('Place order'));
    expect(screen.queryByText(GONE)).toBeNull();
    fireEvent.click(button('Place order'));
    await waitFor(() => expect(launch).toHaveBeenCalledTimes(1));
    expect(placed.map((p) => [p.shipping_method, p.use_wallet, p.address_id])).toEqual([[B.id, true, 5], [D.id, true, 5]]);
  });

  it('two quick taps on Place order send one request', async () => {
    render(<CheckoutPage />);
    await chooseBorzo();
    list = [D];
    const b = button('Place order');
    fireEvent.click(b); fireEvent.click(b);
    await screen.findByRole('dialog');
    expect(placed).toHaveLength(1);
  });

  it('gone while the page is open: no other courier or price is shown, and it cannot be ordered', async () => {
    const { container } = render(<CheckoutPage />);
    await chooseBorzo();
    expect(container.textContent).toContain('1,060');
    list = [D];
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => button('Select delivery option'));
    expect(screen.getAllByText(GONE).length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('960'); // 900 + the other courier's 60
    expect(screen.queryByRole('button', { name: 'Place order' })).toBeNull();
    fireEvent.click(button('Select delivery option'));
    expect(within(await screen.findByRole('dialog')).getByRole('alert')).toHaveTextContent(GONE);
    expect(placed).toHaveLength(0);
  });

  it('back from paying, courier missing for a moment: asking again finds it, and the order goes on with it', async () => {
    outstanding = { order_id: 'O1', resumable: true, address_id: '5', shipping_id: B.id, wallet: false };
    list = [D];
    render(<CheckoutPage />);
    await waitFor(() => button('Select delivery option'));
    list = [D, B];
    fireEvent.click(button('Select delivery option'));
    await waitFor(() => button('Place order'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(button('Place order'));
    await waitFor(() => expect(launch).toHaveBeenCalledTimes(1));
    expect(placed.map((p) => p.shipping_method)).toEqual([B.id]);
  });

  it.each([['is back at once', B], ['moved to fast', { ...B, id: 'fast:Borzo Shipping Service' }]])('refused, but it %s: asks to choose again, never "not available"', async (_, back) => {
    render(<CheckoutPage />);
    await chooseBorzo();
    refuse = true; list = [D, back];
    fireEvent.click(button('Place order'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Please choose your delivery option again.');
    expect(within(sheet).queryByRole('radio', { checked: true })).toBeNull();
    expect(screen.queryByText(GONE)).toBeNull();
  });

  it('the fresh list could not be read: the sheet does not open by itself later', async () => {
    render(<CheckoutPage />);
    await chooseBorzo();
    refuse = true; summaryDown = true;
    fireEvent.click(button('Place order'));
    await waitFor(() => expect(asked.at(-1)).not.toContain('shipping_method'));
    await waitFor(() => button('Select delivery option'));
    fireEvent.click(button('Select delivery option'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close delivery options' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    summaryDown = false;
    const before = asked.length;
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('no courier left at all: no empty sheet and no "choose another"', async () => {
    render(<CheckoutPage />);
    await chooseBorzo();
    list = [];
    fireEvent.click(button('Place order'));
    await waitFor(() => expect(screen.getAllByText(/We don’t deliver to this/).length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); // the first one finishes closing
    expect(screen.queryByText(GONE)).toBeNull();
  });
});
