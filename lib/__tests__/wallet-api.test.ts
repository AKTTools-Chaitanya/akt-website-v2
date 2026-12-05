import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { config } from '../config';
import {
  walletBalance, walletHistory, createTopup, topupStatus, userOwnsWalletOrder, toWalletTxn, WalletUnavailableError,
} from '../wallet-api';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];

function stub(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { status, json: async () => body } as Response;
  }));
}
/** Different responses per call, keyed by a substring of the path. */
function stubByPath(map: Record<string, unknown>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(map).find((k) => url.includes(k));
    return { status: 200, json: async () => (key ? map[key] : { status: false }) } as Response;
  }));
}
const lastBody = () => new URLSearchParams(String(calls[calls.length - 1].init.body ?? ''));
const lastHeaders = () => (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;

beforeEach(() => { calls = []; (config as { readOnly: boolean }).readOnly = false; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('walletBalance (spendable = checkout wallet_amount, hold-aware)', () => {
  it('reads data.wallet_amount from api-view-checkout', async () => {
    stub({ status: true, data: { wallet_amount: 6912, cart_grand_total: 100 } });
    expect(await walletBalance('TKN', 'dev1')).toBe(6912);
    expect(calls[0].url).toContain('api-view-checkout');
    expect(lastHeaders().Authorization).toBe('TKN');
  });

  it('survives an EMPTY cart — balance still read from data on the status:false branch', async () => {
    stub({ status: false, message: 'No items in the cart.', data: { wallet_amount: 1500 } });
    expect(await walletBalance('TKN', 'dev1')).toBe(1500);
  });

  it('throws on a real backend failure (not an empty-cart message)', async () => {
    stub({ status: false, message: 'Something broke', data: {} });
    await expect(walletBalance('TKN', 'dev1')).rejects.toBeInstanceOf(WalletUnavailableError);
  });
});

describe('walletHistory (api-user-wallets)', () => {
  const row = (o: Record<string, unknown>) => ({
    id: '1', transaction_id: 't1', order_id: 'o1', type: 'add', amount: '500',
    remarks: 'Add Money By App', cashfree_order_status: 'PAID', cashfree_payment_session_id: 'SECRET_SESSION', status: '1', created_on: '2026-12-03 10:00:00',
    ...o,
  });

  it('maps rows to UI txns with ledger-derived labels; the settled total is NOT the balance', async () => {
    stub({ status: true, message: 'User wallet records', wallet_amount: null, data: {
      wallet_amount: 0, // settled-only — must NOT be used as the available balance
      wallets: [
        row({ id: '1', type: 'add', status: '1', cashfree_order_status: 'PAID', remarks: 'Add Money By App' }),
        row({ id: '2', type: 'minus', status: '2', cashfree_order_status: 'PAID', remarks: 'Product Purchased' }),
        row({ id: '3', type: 'add', status: '1', remarks: 'Amount refund for the order due to failed activities' }),
      ],
    } });
    const { transactions, hasMore } = await walletHistory('TKN', '0', 1, 20);
    expect(transactions.map((t) => t.label)).toEqual(['Successful', 'Not charged', 'Refunded']);
    expect(transactions[0].direction).toBe('credit');
    expect(transactions[1].direction).toBe('debit');
    expect(hasMore).toBe(false); // 3 rows < limit 20
    expect(lastBody().get('page')).toBe('1');
    expect(lastBody().get('limit')).toBe('20');
  });

  it('never surfaces the cashfree payment session id', async () => {
    const t = toWalletTxn(row({}));
    expect(JSON.stringify(t)).not.toContain('SECRET_SESSION');
    expect(Object.keys(t)).not.toContain('cashfree_payment_session_id');
  });

  it('a full page reports hasMore', async () => {
    stub({ status: true, data: { wallets: Array.from({ length: 20 }, (_, i) => row({ id: String(i) })) } });
    expect((await walletHistory('TKN', '0', 1, 20)).hasMore).toBe(true);
  });

  it('"Records not found." is empty, not an error', async () => {
    stub({ status: false, message: 'Records not found.' });
    expect(await walletHistory('TKN', '0', 9, 20)).toEqual({ transactions: [], hasMore: false });
  });
});

describe('createTopup (api-add-wallet) — no debit', () => {
  it('posts type=add + amount and parses the payment session; calls NO reversal endpoint', async () => {
    stub({ status: true, order_id: 'AKTW-1', order_reponse: { payment_session_id: 'sess_123', order_id: 'AKTW-1' } });
    const r = await createTopup('TKN', '42', 500);
    expect(r).toEqual({ orderId: 'AKTW-1', paymentSessionId: 'sess_123' });
    expect(lastBody().get('type')).toBe('add');
    expect(lastBody().get('amount')).toBe('500');
    expect(lastBody().get('user_id')).toBe('42');
    // exactly one backend call, and it is the add — nothing debits or reverses
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('api-add-wallet');
    expect(calls.some((c) => /drop|revers|debit/i.test(c.url))).toBe(false);
  });

  it('is blocked by the read-only guard', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true });
    await expect(createTopup('TKN', '42', 500)).rejects.toThrow(/read-only/i);
  });

  it('throws when the backend returns no session', async () => {
    stub({ status: true, order_id: 'AKTW-1', order_reponse: {} });
    await expect(createTopup('TKN', '42', 500)).rejects.toBeInstanceOf(WalletUnavailableError);
  });
});

describe('topupStatus (api-cashfree-payment-status, type=wallet)', () => {
  it('posts cashfree_order_id + type=wallet with NO auth header and reads order_reponse.order_status', async () => {
    stub({ status: true, message: 'ok', order_reponse: { order_status: 'PAID' } });
    const r = await topupStatus('AKTW-1');
    expect(r.state).toBe('PAID');
    expect(lastBody().get('cashfree_order_id')).toBe('AKTW-1');
    expect(lastBody().get('type')).toBe('wallet');
    expect(lastHeaders().Authorization).toBeUndefined();
  });

  it('reads a non-PAID status verbatim (classification happens elsewhere)', async () => {
    stub({ status: null, order_reponse: { order_status: 'ACTIVE' } });
    expect((await topupStatus('AKTW-1')).state).toBe('ACTIVE');
  });
});

describe('userOwnsWalletOrder (ownership gate)', () => {
  it('matches the order against the token owner’s own wallet rows', async () => {
    stub({ status: true, data: { wallets: [{ id: '9', cashfree_order_id: 'AKTW-9' }, { id: '8', order_id: 'AKTW-8' }] } });
    expect(await userOwnsWalletOrder('TKN', '0', 'AKTW-9')).toBe(true);
    stub({ status: true, data: { wallets: [{ id: '9', cashfree_order_id: 'AKTW-9' }] } });
    expect(await userOwnsWalletOrder('TKN', '0', 'SOMEONE-ELSE')).toBe(false);
  });
});
