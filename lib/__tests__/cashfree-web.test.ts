import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the SDK package so the dynamic import in launchCashfreeCheckout never loads the real (DOM) SDK.
const { loadMock, checkoutMock } = vi.hoisted(() => ({ loadMock: vi.fn(), checkoutMock: vi.fn() }));
vi.mock('@cashfreepayments/cashfree-js', () => ({ load: loadMock }));

import { classifySdkResult, cashfreeMode, launchCashfreeCheckout } from '../cashfree-web';

describe('classifySdkResult — the SDK result is ADVISORY, never a payment verdict', () => {
  it('a user cancel (payment_aborted) is "aborted", not a failure', () => {
    const o = classifySdkResult({ error: { code: 'payment_aborted', type: 'incomplete_request_error', message: 'Payment has been aborted. Please try again' } });
    expect(o.kind).toBe('aborted');
    expect(o.code).toBe('payment_aborted');
  });

  it('an error recognised only by incomplete_request_error type is still "aborted"', () => {
    expect(classifySdkResult({ error: { type: 'incomplete_request_error' } }).kind).toBe('aborted');
  });

  it('a non-abort error code is "error" (advisory — the backend decides)', () => {
    const o = classifySdkResult({ error: { code: 'payment_failed' } });
    expect(o.kind).toBe('error');
    expect(o.code).toBe('payment_failed');
  });

  it('paymentDetails is "details" — NOT paid; the caller must still verify with the backend', () => {
    expect(classifySdkResult({ paymentDetails: { paymentMethod: 'card' } }).kind).toBe('details');
  });

  it('redirect is "redirect"', () => {
    expect(classifySdkResult({ redirect: true }).kind).toBe('redirect');
  });

  it('empty / null / undefined / primitive shapes are "unknown" (verify anyway)', () => {
    expect(classifySdkResult({}).kind).toBe('unknown');
    expect(classifySdkResult(null).kind).toBe('unknown');
    expect(classifySdkResult(undefined).kind).toBe('unknown');
    expect(classifySdkResult('done').kind).toBe('unknown');
  });

  it('no SDK shape ever yields a positive-payment kind (there is no "paid" outcome here)', () => {
    const kinds = [{ paymentDetails: {} }, { error: { code: 'payment_aborted' } }, { redirect: true }, {}, null].map((r) => classifySdkResult(r).kind);
    // The only authority on PAID is the backend; this module cannot emit a paid verdict.
    expect(kinds.every((k) => k !== ('paid' as unknown))).toBe(true);
  });
});

describe('cashfreeMode', () => {
  it('resolves to a known mode and defaults safely to sandbox', () => {
    expect(['sandbox', 'production']).toContain(cashfreeMode());
    expect(cashfreeMode()).toBe('sandbox'); // NEXT_PUBLIC_CASHFREE_MODE unset in the test env
  });
});

describe('launchCashfreeCheckout — never throws; always returns a normalised outcome', () => {
  beforeEach(() => {
    loadMock.mockReset();
    checkoutMock.mockReset();
    loadMock.mockResolvedValue({ checkout: checkoutMock });
  });
  afterEach(() => vi.resetModules());

  it('guards a missing session id without importing the SDK', async () => {
    const o = await launchCashfreeCheckout('');
    expect(o.kind).toBe('sdk_error');
    expect(loadMock).not.toHaveBeenCalled();
  });

  it('opens the modal with the backend session and redirectTarget _modal', async () => {
    checkoutMock.mockResolvedValue({ paymentDetails: {} });
    const o = await launchCashfreeCheckout('sess_123', 'sandbox');
    expect(loadMock).toHaveBeenCalledWith({ mode: 'sandbox' });
    expect(checkoutMock).toHaveBeenCalledWith({ paymentSessionId: 'sess_123', redirectTarget: '_modal' });
    expect(o.kind).toBe('details');
  });

  it('classifies a resolved cancel as aborted (no throw)', async () => {
    checkoutMock.mockResolvedValue({ error: { code: 'payment_aborted', type: 'incomplete_request_error' } });
    expect((await launchCashfreeCheckout('sess_123')).kind).toBe('aborted');
  });

  it('a load() failure becomes sdk_error, not a thrown error', async () => {
    loadMock.mockRejectedValue(new Error('network'));
    const o = await launchCashfreeCheckout('sess_123');
    expect(o.kind).toBe('sdk_error');
  });

  it('a checkout() throw becomes sdk_error', async () => {
    checkoutMock.mockRejectedValue(new Error('boom'));
    expect((await launchCashfreeCheckout('sess_123')).kind).toBe('sdk_error');
  });
});
