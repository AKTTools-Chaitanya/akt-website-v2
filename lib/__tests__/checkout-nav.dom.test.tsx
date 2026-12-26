import { describe, expect, it, vi, afterEach } from 'vitest';
import { installReturnToCheckoutGuard, closeCashfreeModal } from '../checkout-nav';
import { MODAL_CONTAINER_ID } from '../cashfree-web';
import { captureCashfreeScrollFromDom, _resetCashfreeScroll } from '../cashfree-scroll';

/**
 * AKT-PAYBACK (2026-12-24) — the browser-Back guard that keeps a customer inside the resumable checkout
 * while a payment is held, instead of letting repeated Back walk the history out of AKT (the field
 * defect: Back during/after the Cashfree modal escaping to a Google new tab). RE-ARMING: every Back
 * re-pushes the sentinel and runs onBack, until the caller tears it down (PAID / terminal / explicit
 * leave). Runs in jsdom (window.history + popstate).
 */
describe('installReturnToCheckoutGuard (AKT-PAYBACK, re-arming)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('arms exactly one sentinel history entry when the guard is installed', () => {
    const spy = vi.spyOn(window.history, 'pushState');
    const cleanup = installReturnToCheckoutGuard(() => {});
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ aktPayOverlay: true }, '');
    cleanup();
  });

  it('runs onBack on a Back press (popstate) — dismiss the overlay, stay on /checkout', () => {
    const onBack = vi.fn();
    const cleanup = installReturnToCheckoutGuard(onBack);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('RE-ARMS on every Back: repeated/rapid Back keeps returning to checkout and never stops being handled', () => {
    const onBack = vi.fn();
    const spy = vi.spyOn(window.history, 'pushState');
    const cleanup = installReturnToCheckoutGuard(onBack);
    spy.mockClear(); // ignore the seed push; count only re-arms
    // three consecutive Back presses (the owner's explicit test)
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(3);         // every Back handled → none escapes AKT
    expect(spy).toHaveBeenCalledTimes(3);            // a fresh sentinel re-armed after each Back
    expect(spy).toHaveBeenLastCalledWith({ aktPayOverlay: true }, '');
    cleanup();
  });

  it('after cleanup (payment resolved / explicit leave), Back no longer runs onBack — normal Back restored', () => {
    const onBack = vi.fn();
    const cleanup = installReturnToCheckoutGuard(onBack);
    cleanup();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).not.toHaveBeenCalled();
  });

  it('a re-installed guard (overlay reopens, e.g. Continue payment) traps again', () => {
    const onBack = vi.fn();
    const c1 = installReturnToCheckoutGuard(onBack);
    window.dispatchEvent(new PopStateEvent('popstate'));
    c1();
    const c2 = installReturnToCheckoutGuard(onBack);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
    c2();
    expect(onBack).toHaveBeenCalledTimes(3); // 1 (first session) + 2 (second session)
    // after the final cleanup, Back is unguarded again
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(3);
  });

  // AKT-PAYBACK2 (2026-12-24): the cross-origin Cashfree iframe interposes its own history entry above a
  // pre-armed sentinel, so when the modal is already open at install we must arm an EXTRA sentinel above
  // it (so the first Back pops our entry, not the iframe's).
  it('arms an extra sentinel above the modal when the Cashfree container is already open at install', () => {
    const container = document.createElement('div');
    container.id = MODAL_CONTAINER_ID;
    document.body.appendChild(container);
    try {
      const spy = vi.spyOn(window.history, 'pushState');
      const cleanup = installReturnToCheckoutGuard(() => {});
      // seed sentinel + one armed ABOVE the open modal
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(spy).toHaveBeenLastCalledWith({ aktPayOverlay: true }, '');
      cleanup();
    } finally {
      container.remove();
    }
  });
});

describe('closeCashfreeModal (AKT-PAYBACK2)', () => {
  afterEach(() => {
    document.getElementById(MODAL_CONTAINER_ID)?.remove();
  });

  it('returns false and does nothing when no Cashfree sheet is open', () => {
    expect(document.getElementById(MODAL_CONTAINER_ID)).toBeNull();
    expect(closeCashfreeModal()).toBe(false);
  });

  it('removes the Cashfree container (closes the sheet) and returns true when one is open', () => {
    const container = document.createElement('div');
    container.id = MODAL_CONTAINER_ID;
    document.body.appendChild(container);
    expect(closeCashfreeModal()).toBe(true);
    expect(document.getElementById(MODAL_CONTAINER_ID)).toBeNull();
  });
});

/**
 * AKT-CFSCROLL — closing the sheet must ALSO undo the SDK's body scroll-lock, else the page is left
 * unscrollable until a reload (the reported mobile Back / UPI-return defect).
 */
describe('closeCashfreeModal restores body scroll (AKT-CFSCROLL)', () => {
  afterEach(() => {
    document.getElementById(MODAL_CONTAINER_ID)?.remove();
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    _resetCashfreeScroll();
  });

  it('un-sticks a body the SDK locked (overflow:hidden) when the sheet is dismissed via Back', () => {
    // 1) before the sheet opens we snapshot the at-rest styles
    document.body.style.overflow = '';
    captureCashfreeScrollFromDom();
    // 2) SDK opens the sheet: it injects its container AND locks background scroll on <body>
    const container = document.createElement('div');
    container.id = MODAL_CONTAINER_ID;
    document.body.appendChild(container);
    document.body.style.overflow = 'hidden';
    // 3) customer presses Back → V2 dismisses the sheet
    expect(closeCashfreeModal()).toBe(true);
    // 4) the sheet is gone AND the body is scrollable again (the regression this fixes)
    expect(document.getElementById(MODAL_CONTAINER_ID)).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('still restores scroll when the sheet was already closed by the SDK (container gone, body stuck)', () => {
    document.body.style.overflow = '';
    captureCashfreeScrollFromDom();
    document.body.style.overflow = 'hidden'; // SDK left the lock but its own close already removed the node
    expect(closeCashfreeModal()).toBe(false); // no container to remove
    expect(document.body.style.overflow).toBe(''); // ...but the lock is still healed
  });
});
