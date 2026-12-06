/**
 * Reference-counted background scroll lock, shared by every `Sheet` instance.
 *
 * Why counted: sheets can OVERLAP. Tapping "Checkout" in the cart drawer closes the drawer (a Sheet,
 * whose exit animation keeps it mounted ~220ms) while the checkout route opens the login modal (another
 * Sheet). With a per-instance capture/restore, the login Sheet mounts while the body is still
 * `overflow:hidden` from the drawer, records "hidden" as the value to restore, and reapplies it when it
 * closes — leaving the page permanently unscrollable (the confirmed bug).
 *
 * Counting fixes it: the body is locked when the FIRST sheet opens (saving whatever `overflow` was there
 * before any lock) and restored only when the LAST sheet closes. Nested opens never re-capture, so the
 * saved value is always the genuine pre-lock one.
 *
 * Framework-free and injectable so the counting is unit-tested without a DOM.
 */

/** The minimal shape we touch — `document.body` satisfies it; tests pass a stub. */
export interface ScrollLockTarget {
  style: { overflow: string };
}

let lockCount = 0;
let savedOverflow = '';

export function lockScroll(target: ScrollLockTarget): void {
  if (lockCount === 0) {
    savedOverflow = target.style.overflow;
    target.style.overflow = 'hidden';
  }
  lockCount += 1;
}

export function unlockScroll(target: ScrollLockTarget): void {
  if (lockCount === 0) return; // defensive: never underflow or restore when nothing is locked
  lockCount -= 1;
  if (lockCount === 0) {
    target.style.overflow = savedOverflow;
    savedOverflow = '';
  }
}

/** Test-only: reset the module counter between cases. */
export function _resetScrollLock(): void {
  lockCount = 0;
  savedOverflow = '';
}
