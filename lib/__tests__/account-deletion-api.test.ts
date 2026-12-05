import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { config } from '../config';
import { parseDeletionRequest, requestAccountDeletion, DeletionUnavailableError } from '../account-deletion-api';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function stub(body: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (!ok) throw new Error('network');
    return { status: 200, json: async () => body } as Response;
  }));
}
const lastHeaders = () => (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;
const lastBody = () => String(calls[calls.length - 1].init.body ?? '');

beforeEach(() => { calls = []; (config as { readOnly: boolean }).readOnly = false; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('parseDeletionRequest — modelled outcomes (bodies the deployed PHP emits)', () => {
  it('sent → ref + masked phone + expiry', () => {
    expect(parseDeletionRequest({ status: true, deletion_ref: 'del_abc12345', masked_phone: '******3210', otp_expires_in: 600 }))
      .toEqual({ kind: 'sent', ref: 'del_abc12345', maskedPhone: '******3210', expiresIn: 600 });
  });
  it('already_confirmed → already', () => {
    expect(parseDeletionRequest({ status: true, deletion_ref: 'del_abc12345', already_confirmed: true, state: 'purging' }))
      .toEqual({ kind: 'already', ref: 'del_abc12345', state: 'purging' });
  });
  it('wallet balance → blocked with the amount', () => {
    expect(parseDeletionRequest({ status: false, blocked: true, reason: 'wallet_balance', message: 'You still have a wallet balance.', details: { wallet_balance: 250 }, support_url: 'https://akinfotools.com/delete-account' }))
      .toMatchObject({ kind: 'blocked', reason: 'wallet_balance', walletBalance: 250 });
  });
  it('order in progress → blocked with order ids', () => {
    expect(parseDeletionRequest({ status: false, blocked: true, reason: 'order_in_progress', message: 'm', details: { order_ids: ['2269871791911663'] } }))
      .toMatchObject({ kind: 'blocked', reason: 'order_in_progress', orderIds: ['2269871791911663'] });
  });
  it('payment_in_flight → blocked even though details is an EMPTY ARRAY', () => {
    const r = parseDeletionRequest({ status: false, blocked: true, reason: 'payment_in_flight', message: 'm', details: [] });
    expect(r).toMatchObject({ kind: 'blocked', reason: 'payment_in_flight' });
    expect((r as { walletBalance?: number }).walletBalance).toBeUndefined();
  });
  it('feature off → unavailable (not an error)', () => {
    expect(parseDeletionRequest({ status: false, code: 'disabled', message: 'Account deletion is not available right now.' }))
      .toEqual({ kind: 'unavailable', message: 'Account deletion is not available right now.' });
  });
  it('rate limited → rate_limited (not an error)', () => {
    expect(parseDeletionRequest({ status: false, code: 'rate_limited', message: 'Too many requests.' }))
      .toEqual({ kind: 'rate_limited', message: 'Too many requests.' });
  });
});

describe('parseDeletionRequest — faults throw', () => {
  it('schema drift (ref under 8 chars) throws', () => {
    expect(() => parseDeletionRequest({ status: true, deletion_ref: 'short' })).toThrow(DeletionUnavailableError);
  });
  it('an unmodelled status:false (e.g. Unauthorized) throws', () => {
    expect(() => parseDeletionRequest({ status: false, message: 'Unauthorized access.' })).toThrow(DeletionUnavailableError);
  });
});

describe('requestAccountDeletion', () => {
  it('POSTs the raw token with NO identity in the body', async () => {
    stub({ status: true, deletion_ref: 'del_abc12345', masked_phone: '******3210', otp_expires_in: 600 });
    const r = await requestAccountDeletion('TKN');
    expect(r).toMatchObject({ kind: 'sent', ref: 'del_abc12345' });
    expect(calls[0].url).toContain('api-request-account-deletion');
    expect(lastHeaders().Authorization).toBe('TKN');
    expect(lastBody()).toBe(''); // empty body — no identity, no fields
  });
  it('maps a network failure to DeletionUnavailableError', async () => {
    stub({}, false);
    await expect(requestAccountDeletion('TKN')).rejects.toBeInstanceOf(DeletionUnavailableError);
  });
  it('is blocked by the read-only guard (never fires an OTP from a read-only env)', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true, deletion_ref: 'del_abc12345' });
    await expect(requestAccountDeletion('TKN')).rejects.toThrow(/read-only/i);
  });
});
