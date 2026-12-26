import { MODAL_CONTAINER_ID } from './cashfree-web';
import { restoreCashfreeScrollFromDom } from './cashfree-scroll';

/**
 * AKT-UPIRETURN / AKT-PAYBACK — keep the customer on the resumable checkout when they press Back while
 * the Cashfree payment experience is open, instead of letting Back escape AKT (to Cart / Home / a Google
 * new tab) or leave a dead Cashfree sheet on screen.
 *
 * THE PROBLEM (confirmed at runtime against the real sandbox modal, 2026-12-24). The Cashfree v3
 * `_modal` is a CROSS-ORIGIN iframe (`sdk.cashfree.com`) injected into `#cashfree-modal-container`.
 * Two things follow, both verified live:
 *   1. The iframe's own navigation creates joint session-history entries that sit ON TOP of any sentinel
 *      we armed before it opened. A customer's Back then navigates the IFRAME (its popstate fires on the
 *      cross-origin frame, NOT on our window), so a guard that only listens to the parent `popstate`
 *      never hears the first Back — "Back does nothing", then further Backs walk out of AKT.
 *   2. The SDK exposes NO programmatic close for a hosted `_modal` (no `close()`, no `onClose`). Removing
 *      `#cashfree-modal-container` is the only way to dismiss the sheet; it leaves only the SDK's hidden
 *      0×0 comms iframe, exactly as the SDK's OWN close does (safe — validated live). The caller's
 *      `onBack` performs that removal; this guard only owns the history side.
 *
 * THE GUARD. While the payment is held:
 *   - seed a sentinel, and RE-ARM a fresh one on every Back, so repeated/rapid Back can NEVER walk the
 *     history out of AKT while the payment is held (net history change per Back is zero);
 *   - because the iframe interposes its own entries, also RE-ARM a sentinel ABOVE the modal whenever the
 *     Cashfree container appears and on each iframe (re)load — so the sentinel is back on top and the
 *     customer's Back reaches us rather than being swallowed by the iframe;
 *   - every Back runs `onBack`, which dismisses the overlay to the resumable checkout form AND closes the
 *     Cashfree sheet (caller removes the container), so the customer actually lands back on checkout.
 *
 * It never runs when no payment is held (Back everywhere else is untouched), and the caller removes it
 * (the returned cleanup) when the payment resolves (PAID / confirmed terminal) or the customer leaves via
 * an explicit control. SSR / sandboxed-history safe (a no-op where `window.history` is unavailable).
 */
export function installReturnToCheckoutGuard(onBack: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') {
    return () => {};
  }
  let active = true;
  const arm = () => {
    try {
      window.history.pushState({ aktPayOverlay: true }, '');
    } catch {
      /* history blocked (sandbox) — fall through; Back stays unguarded, the pre-fix behaviour. */
    }
  };
  arm(); // seed the first sentinel beneath the next Back

  const onPop = () => {
    if (!active) return;
    // RE-ARM before handling, so the NEXT Back is trapped too: repeated Back can never walk the history
    // out of AKT while the payment is held. pushState does not itself fire popstate, so this cannot loop.
    arm();
    onBack();
  };
  window.addEventListener('popstate', onPop);

  // AKT-PAYBACK2 (2026-12-24): the cross-origin Cashfree iframe interposes its own history entries above
  // our sentinel the moment the sheet opens, so a pre-armed sentinel is NOT enough — the first Back would
  // navigate the iframe, not pop our entry. Re-arm a sentinel ABOVE the modal whenever its container
  // appears, and again on each full iframe (re)load, so OUR entry is on top when the customer presses
  // Back. Best-effort: a `load` listener on the cross-origin iframe fires on our window for the element's
  // load without reading the frame; SPA sub-navigations inside the sheet are covered by the re-arm on
  // every popstate above (at worst one extra Back, never an escape). DOM-less environments skip this.
  let observer: MutationObserver | null = null;
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined' && document.body) {
    const seen = new WeakSet<HTMLIFrameElement>();
    const armAboveModal = () => {
      if (!active) return;
      const container = document.getElementById(MODAL_CONTAINER_ID);
      if (!container) return;
      arm(); // put a sentinel above the container's current joint-history entry
      const iframe = container.querySelector('iframe');
      if (iframe && !seen.has(iframe)) {
        seen.add(iframe);
        // Each full (re)load of the sheet's iframe pushes its entry on top again → re-assert our sentinel.
        iframe.addEventListener('load', () => { if (active) arm(); });
      }
    };
    let wasOpen = !!document.getElementById(MODAL_CONTAINER_ID);
    if (wasOpen) armAboveModal();
    observer = new MutationObserver(() => {
      const isOpen = !!document.getElementById(MODAL_CONTAINER_ID);
      if (isOpen && !wasOpen) armAboveModal(); // modal just appeared
      wasOpen = isOpen;
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  return () => {
    active = false;
    window.removeEventListener('popstate', onPop);
    observer?.disconnect();
  };
}

/**
 * Dismiss the Cashfree hosted `_modal` sheet. The v3 SDK has no programmatic close for `_modal`, so the
 * supported-by-observation mechanism (the SDK removes `#cashfree-modal-container` on its own close, which
 * `waitForModalClose` watches) is mirrored here: remove the container node. Verified live (2026-12-24):
 * this hides the sheet and leaves only the SDK's hidden 0×0 `display:none` comms iframe — the SAME end
 * state as the customer closing the sheet with Cashfree's own ✕ — so it leaves no visible or interactive
 * iframe behind. It changes NOTHING about the payment: the verdict stays backend-authoritative
 * (`/api/payment/status`), the order stays ACTIVE/resumable, and the attempt is merely abandoned.
 * Returns true if a sheet was present and removed. No-op (false) off-DOM or when no sheet is open.
 */
export function closeCashfreeModal(): boolean {
  if (typeof document === 'undefined') return false;
  const container = document.getElementById(MODAL_CONTAINER_ID);
  // AKT-CFSCROLL: the SDK locks background scroll on `document.body` when the sheet opens and restores
  // it only via its OWN close. Removing the container dismisses the sheet but never runs that restore,
  // so we must undo the body/html scroll-lock ourselves — else the page stays unscrollable until a
  // reload (the reported mobile Back / UPI-return defect). Idempotent (no-op if nothing was captured),
  // and run on EVERY dismissal — including when the container is already gone (the SDK's own ✕ closed
  // it) — so no return path can leave the body stuck.
  container?.remove();
  restoreCashfreeScrollFromDom();
  return !!container;
}
