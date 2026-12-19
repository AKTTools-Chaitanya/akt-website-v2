import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the SDK package so the dynamic import in launchCashfreeCheckout never loads the real (DOM) SDK.
const { loadMock, checkoutMock } = vi.hoisted(() => ({ loadMock: vi.fn(), checkoutMock: vi.fn() }));
vi.mock('@cashfreepayments/cashfree-js', () => ({ load: loadMock }));

import { classifySdkResult, cashfreeMode, launchCashfreeCheckout, makeDisappearTracker, dropStatusForSdk } from '../cashfree-web';

describe('dropStatusForSdk — AKT-UPIBACK: the web SDK never asserts USERDROPPED (New-App parity)', () => {
  // The web SDK resolves a UPI-app round-trip (select UPI → leave → Back) and a deliberate sheet
  // dismissal as the SAME `payment_aborted` → `aborted`; it cannot tell them apart, so V2 asserts
  // nothing and always reconciles. (docs/incidents/V2_UPI_BACK_WALLET_RESTORATION_2026-12-19.md)
  it('UPI selected → Back (aborted) → RECONCILE, never USERDROPPED', () => {
    expect(dropStatusForSdk('aborted')).toBe('RECONCILE');
  });
  it('Cashfree sheet close (closed) → RECONCILE', () => {
    expect(dropStatusForSdk('closed')).toBe('RECONCILE');
  });
  it('EVERY outcome reconciles — no kind ever asserts USERDROPPED', () => {
    for (const k of ['aborted', 'closed', 'unknown', 'redirect', 'error', 'details', 'sdk_error'] as const) {
      expect(dropStatusForSdk(k)).toBe('RECONCILE');
      expect(dropStatusForSdk(k)).not.toBe('USERDROPPED');
    }
  });
  it('an ambiguous payment abort is classified "aborted" but still maps to RECONCILE (never a definitive drop)', () => {
    const o = classifySdkResult({ error: { code: 'payment_aborted', type: 'incomplete_request_error' } });
    expect(o.kind).toBe('aborted'); // SDK-level classification is unchanged…
    expect(dropStatusForSdk(o.kind)).toBe('RECONCILE'); // …but it no longer asserts the customer dropped.
  });
});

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

describe('makeDisappearTracker — the present→absent modal-close signal (DOM-free, pure)', () => {
  it('never trips while the element has never appeared', () => {
    let present = false;
    const t = makeDisappearTracker(() => present);
    expect(t.step()).toBe(false);
    expect(t.step()).toBe(false);
    expect(t.appeared).toBe(false);
  });

  it('trips exactly on the transition after it has appeared then been removed', () => {
    let present = false;
    const t = makeDisappearTracker(() => present);
    present = true;  expect(t.step()).toBe(false); // it appeared
    expect(t.appeared).toBe(true);
    expect(t.step()).toBe(false);                   // still present
    present = false; expect(t.step()).toBe(true);   // present -> absent = sheet closed
  });

  it('counts an element already present at seed time, then removed, as a close', () => {
    let present = true;
    const t = makeDisappearTracker(() => present);
    expect(t.appeared).toBe(true);
    expect(t.step()).toBe(false);                   // still present
    present = false; expect(t.step()).toBe(true);   // closed
  });
});

describe('launchCashfreeCheckout — off-DOM, the SDK promise alone decides (close-detector never wins)', () => {
  it('still returns the SDK outcome when there is no document (unit/SSR env)', async () => {
    loadMock.mockResolvedValue({ checkout: checkoutMock });
    checkoutMock.mockResolvedValue({ error: { code: 'payment_aborted', type: 'incomplete_request_error' } });
    const o = await launchCashfreeCheckout('sess_x');
    expect(o.kind).toBe('aborted'); // not 'closed' — the detector cannot observe without a DOM
  });
});
