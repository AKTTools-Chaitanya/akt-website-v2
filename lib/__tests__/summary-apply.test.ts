import { describe, it, expect } from 'vitest';
import { shouldApplySummary, shouldForwardCartToCheckout } from '@/lib/summary-apply';

describe('shouldApplySummary — pricing-response sequencing + basket-identity echo (AKT-UPIRETURN)', () => {
  const base = { reqId: 2, latestReqId: 2, requestedAddressId: 10, responseAddressId: 10 };

  it('applies the latest response priced for the requested address', () => {
    expect(shouldApplySummary(base)).toBe(true);
  });

  it('drops a response a newer request has superseded (stale)', () => {
    expect(shouldApplySummary({ ...base, reqId: 1, latestReqId: 2 })).toBe(false);
  });

  it('REVERSED response order: an older request resolving last is dropped; the latest wins', () => {
    // Two requests in flight: #1 (default basket, no wallet), then #2 (restored basket, committed wallet).
    // They resolve in reversed order — #2 first, then #1. Only #2 (the latest) may be applied; #1 is
    // dropped, so it can never overwrite the restored, wallet-matched summary.
    const latest = 2;
    const resolveSecondThenFirst = [
      { reqId: 2, addr: 10 }, // resolves first — latest → applied
      { reqId: 1, addr: 99 }, // resolves second — stale → dropped
    ];
    const applied = resolveSecondThenFirst.filter((x) =>
      shouldApplySummary({ reqId: x.reqId, latestReqId: latest, requestedAddressId: 10, responseAddressId: x.addr }),
    );
    expect(applied).toEqual([{ reqId: 2, addr: 10 }]);
  });

  it('drops the latest response if the server priced a DIFFERENT address than requested', () => {
    expect(shouldApplySummary({ ...base, requestedAddressId: 10, responseAddressId: 99 })).toBe(false);
  });

  it('matches address id across string/number forms', () => {
    expect(shouldApplySummary({ ...base, requestedAddressId: 10, responseAddressId: '10' })).toBe(true);
    expect(shouldApplySummary({ ...base, requestedAddressId: '10', responseAddressId: 10 })).toBe(true);
  });

  it('a null address on either side is not a mismatch (no address requested, or server returned none)', () => {
    expect(shouldApplySummary({ ...base, requestedAddressId: null, responseAddressId: 10 })).toBe(true);
    expect(shouldApplySummary({ ...base, requestedAddressId: 10, responseAddressId: null })).toBe(true);
    expect(shouldApplySummary({ ...base, requestedAddressId: 10, responseAddressId: undefined })).toBe(true);
  });
});

describe('shouldForwardCartToCheckout — cart remount recovery truth table (AKT-UPIRETURN)', () => {
  it('forwards ONLY when returning from a payment AND a resumable order exists', () => {
    expect(shouldForwardCartToCheckout({ returningFromPayment: true, hasResumableOrder: true })).toBe(true);
  });
  it('does NOT redirect an ordinary cart visit (no payment in flight), even with a resumable order', () => {
    expect(shouldForwardCartToCheckout({ returningFromPayment: false, hasResumableOrder: true })).toBe(false);
  });
  it('does NOT redirect when returning from payment but nothing resumable remains (e.g. it was paid)', () => {
    expect(shouldForwardCartToCheckout({ returningFromPayment: true, hasResumableOrder: false })).toBe(false);
  });
  it('does NOT redirect a plain cart visit', () => {
    expect(shouldForwardCartToCheckout({ returningFromPayment: false, hasResumableOrder: false })).toBe(false);
  });
});
