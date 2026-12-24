import { describe, expect, it, vi, afterEach } from 'vitest';
import { installReturnToCheckoutGuard } from '../checkout-nav';

/**
 * AKT-UPIRETURN — the browser-Back guard that keeps a customer returning from an external UPI app on
 * the resumable checkout instead of dropping them to /cart. Runs in jsdom (window.history + popstate).
 */
describe('installReturnToCheckoutGuard (AKT-UPIRETURN)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('pushes exactly one sentinel history entry when the overlay opens', () => {
    const spy = vi.spyOn(window.history, 'pushState');
    const cleanup = installReturnToCheckoutGuard(() => {});
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ aktPayOverlay: true }, '');
    cleanup();
  });

  it('runs onBack when the customer presses Back (popstate) — dismiss the overlay, stay on /checkout', () => {
    const onBack = vi.fn();
    const cleanup = installReturnToCheckoutGuard(onBack);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('cannot loop: a popstate never re-pushes a history entry', () => {
    const spy = vi.spyOn(window.history, 'pushState');
    const cleanup = installReturnToCheckoutGuard(() => {});
    spy.mockClear();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(spy).not.toHaveBeenCalled();
    cleanup();
  });

  it('after cleanup, Back no longer runs onBack (normal Back restored everywhere else)', () => {
    const onBack = vi.fn();
    const cleanup = installReturnToCheckoutGuard(onBack);
    cleanup();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).not.toHaveBeenCalled();
  });

  it('consumes exactly ONE Back per overlay session: reopening guards again', () => {
    const onBack = vi.fn();
    const c1 = installReturnToCheckoutGuard(onBack);
    window.dispatchEvent(new PopStateEvent('popstate')); // first dismissal
    c1();
    const c2 = installReturnToCheckoutGuard(onBack); // overlay reopens (e.g. Continue payment)
    window.dispatchEvent(new PopStateEvent('popstate')); // second dismissal
    c2();
    expect(onBack).toHaveBeenCalledTimes(2);
    // After the final cleanup, Back is unguarded again.
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(2);
  });
});
