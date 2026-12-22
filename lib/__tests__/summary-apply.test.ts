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

  // AKT-UPIRETURN2 — courier echo. sameBasket (the committed-wallet match) is keyed on the courier too,
  // so a response priced for a different courier than requested must not overwrite the restored summary.
  it('applies a response priced for the requested courier', () => {
    expect(shouldApplySummary({ ...base, requestedShippingId: 'standard:Borzo', responseShippingId: 'standard:Borzo' })).toBe(true);
  });

  it('drops a response the server priced for a DIFFERENT courier than requested', () => {
    expect(shouldApplySummary({ ...base, requestedShippingId: 'standard:Borzo', responseShippingId: 'fast:Delhivery' })).toBe(false);
  });

  it('a null courier on either side is not a mismatch (none sent on a resume gate, or server default pick)', () => {
    expect(shouldApplySummary({ ...base, requestedShippingId: null, responseShippingId: 'standard:Borzo' })).toBe(true);
    expect(shouldApplySummary({ ...base, requestedShippingId: 'standard:Borzo', responseShippingId: null })).toBe(true);
    expect(shouldApplySummary({ ...base, requestedShippingId: 'standard:Borzo', responseShippingId: undefined })).toBe(true);
  });

  it('a courier-less request (both omitted) is unaffected — back-compat with the 4-arg call', () => {
    expect(shouldApplySummary(base)).toBe(true);
  });
});

describe('shouldForwardCartToCheckout — cart remount recovery truth table (AKT-UPIRETURN / AKT-UPIRETURN-FWD)', () => {
  // The forward keys on a resumable outstanding order ALONE — NOT on the per-tab sessionStorage marker,
  // which is lost exactly when the UPI return reloads/recreates the tab (the case this recovery exists
  // for). Reproduced on a physical Android device: with the marker gone and an outstanding order, the
  // old AND-logic stranded the customer on /cart.
  it('forwards whenever a resumable outstanding order exists (robust to a lost return marker — point 5)', () => {
    expect(shouldForwardCartToCheckout({ hasResumableOrder: true })).toBe(true);
  });
  it('does NOT redirect an ordinary cart visit with no outstanding order (point 6)', () => {
    expect(shouldForwardCartToCheckout({ hasResumableOrder: false })).toBe(false);
  });
});
