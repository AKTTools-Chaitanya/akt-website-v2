import { describe, it, expect, beforeEach } from 'vitest';
import { markPaymentInFlight, clearPaymentInFlight, paymentInFlightRecently } from '@/lib/checkout-resume-marker';

describe('checkout resume marker — payment-excursion flag (AKT-UPIRETURN)', () => {
  beforeEach(() => {
    try { sessionStorage.clear(); } catch { /* ignore */ }
  });

  it('is absent until a payment is marked in flight', () => {
    expect(paymentInFlightRecently()).toBe(false);
  });

  it('reads back true right after marking', () => {
    const now = 1_000_000;
    markPaymentInFlight(now);
    expect(paymentInFlightRecently(now)).toBe(true);
    expect(paymentInFlightRecently(now + 60_000)).toBe(true); // a minute later, still within TTL
  });

  it('clears on demand (the cart forward consumes it)', () => {
    markPaymentInFlight(1_000_000);
    clearPaymentInFlight();
    expect(paymentInFlightRecently(1_000_000)).toBe(false);
  });

  it('self-expires after the 15-minute TTL and removes the stale value', () => {
    const now = 1_000_000;
    markPaymentInFlight(now);
    expect(paymentInFlightRecently(now + 15 * 60 * 1000 + 1)).toBe(false);
    // the stale marker was removed, so a later check without re-marking still reads false
    expect(sessionStorage.getItem('akt_resume_checkout')).toBeNull();
  });

  it('treats a corrupt or future-dated value as absent', () => {
    sessionStorage.setItem('akt_resume_checkout', 'not-a-number');
    expect(paymentInFlightRecently(1_000_000)).toBe(false);
    sessionStorage.setItem('akt_resume_checkout', String(2_000_000));
    expect(paymentInFlightRecently(1_000_000)).toBe(false); // marked "in the future" → ignored
  });

  it('survives a simulated tab reload (sessionStorage persists within the tab)', () => {
    const now = 1_000_000;
    markPaymentInFlight(now);
    // a reload keeps sessionStorage; the module has no in-memory state, so a fresh read still sees it
    expect(paymentInFlightRecently(now + 5000)).toBe(true);
  });
});
