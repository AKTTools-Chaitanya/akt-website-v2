import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { config } from '../config';
import {
  parseDeletionRequest, requestAccountDeletion,
  parseDeletionConfirm, confirmAccountDeletion,
  DeletionUnavailableError,
} from '../account-deletion-api';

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

describe('parseDeletionConfirm — modelled outcomes', () => {
  it('status:true → deleted with state/deletedAt/authRevoked/retained', () => {
    expect(parseDeletionConfirm({ status: true, deletion_ref: 'del_abc12345', state: 'completed', deleted_at: '2026-10-14 18:40:04', auth_revoked: true, retained: ['orders_and_invoices', 'gst_records', 'payment_records', 'wallet_ledger'] }))
      .toEqual({ kind: 'deleted', ref: 'del_abc12345', state: 'completed', deletedAt: '2026-10-14 18:40:04', authRevoked: true, retained: ['orders_and_invoices', 'gst_records', 'payment_records', 'wallet_ledger'] });
  });
  it('idempotent verified window → deleted with deletedAt null', () => {
    expect(parseDeletionConfirm({ status: true, deletion_ref: 'del_abc12345', state: 'verified', deleted_at: null, auth_revoked: true, retained: [] }))
      .toEqual({ kind: 'deleted', ref: 'del_abc12345', state: 'verified', deletedAt: null, authRevoked: true, retained: [] });
  });
  it('re-checked gate → blocked (order placed since the request)', () => {
    expect(parseDeletionConfirm({ status: false, blocked: true, reason: 'order_in_progress', message: 'm', details: { order_ids: ['2269871791911663'] } }))
      .toMatchObject({ kind: 'blocked', reason: 'order_in_progress', orderIds: ['2269871791911663'] });
  });
  it('payment_in_flight blocked at confirm with details:[] still parses', () => {
    expect(parseDeletionConfirm({ status: false, blocked: true, reason: 'payment_in_flight', message: 'm', details: [] }))
      .toMatchObject({ kind: 'blocked', reason: 'payment_in_flight' });
  });
  it('otp_invalid → bad_code (retry in place)', () => {
    expect(parseDeletionConfirm({ status: false, code: 'otp_invalid', message: 'That code is not correct.' }))
      .toEqual({ kind: 'bad_code', message: 'That code is not correct.' });
  });
  it('otp_expired and ref_unknown → restart', () => {
    expect(parseDeletionConfirm({ status: false, code: 'otp_expired', message: 'That code has expired. Please start again.' }))
      .toEqual({ kind: 'restart', message: 'That code has expired. Please start again.' });
    expect(parseDeletionConfirm({ status: false, code: 'ref_unknown', message: 'That request could not be found.' }))
      .toEqual({ kind: 'restart', message: 'That request could not be found.' });
  });
  it('unmodelled status:false throws', () => {
    expect(() => parseDeletionConfirm({ status: false, message: 'Could not complete account deletion.' })).toThrow(DeletionUnavailableError);
  });
});

describe('confirmAccountDeletion', () => {
  it('POSTs deletion_ref + otp (raw token), and NEVER the typed word or identity', async () => {
    stub({ status: true, deletion_ref: 'del_abc12345', state: 'completed', deleted_at: 'x', auth_revoked: true, retained: ['orders_and_invoices'] });
    const r = await confirmAccountDeletion('TKN', { ref: 'del_abc12345', otp: '123456' });
    expect(r).toMatchObject({ kind: 'deleted', authRevoked: true });
    expect(calls[0].url).toContain('api-confirm-account-deletion');
    expect(lastHeaders().Authorization).toBe('TKN');
    const body = new URLSearchParams(lastBody());
    expect(body.get('deletion_ref')).toBe('del_abc12345');
    expect(body.get('otp')).toBe('123456');
    for (const k of ['DELETE', 'delete', 'confirm', 'user_id', 'email', 'mobile', 'name']) expect(body.get(k)).toBeNull();
  });
  it('maps a network failure to DeletionUnavailableError', async () => {
    stub({}, false);
    await expect(confirmAccountDeletion('TKN', { ref: 'r', otp: '123456' })).rejects.toBeInstanceOf(DeletionUnavailableError);
  });
  it('is blocked by the read-only guard (never confirms from a read-only env)', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true, deletion_ref: 'r', state: 'completed' });
    await expect(confirmAccountDeletion('TKN', { ref: 'r', otp: '123456' })).rejects.toThrow(/read-only/i);
  });
});
