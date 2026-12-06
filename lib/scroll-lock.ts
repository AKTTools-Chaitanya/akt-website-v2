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
 * before any lock) and restored only when the LAST sheet closes.
 *
 * Two robustness guarantees on top of plain counting:
 *  - The count lives on `globalThis`, not a module `let`. In dev, React Fast Refresh re-evaluates a
 *    changed module (new scope → a module `let` would reset to 0 while sheets are still open and the
 *    body is still `hidden`, desyncing the count from reality and stranding the lock). A global survives
 *    the reload, so the count stays truthful across hot updates. (Production has no HMR; this is belt-and-
 *    braces.)
 *  - A resting `overflow:hidden` is never legitimate for this app (only this lock sets it), so it is
 *    never captured as the value to restore — it is coerced to '' . That self-heals any body left stuck
 *    by an earlier build/hot-update, instead of faithfully restoring the stuck value.
 *
 * Framework-free and injectable so the counting is unit-tested without a DOM.
 */

/** The minimal shape we touch — `document.body` satisfies it; tests pass a stub. */
export interface ScrollLockTarget {
  style: { overflow: string };
}

interface LockState {
  count: number;
  saved: string;
}

const KEY = '__aktScrollLock__';
function state(): LockState {
  const g = globalThis as unknown as Record<string, LockState | undefined>;
  return (g[KEY] ??= { count: 0, saved: '' });
}

export function lockScroll(target: ScrollLockTarget): void {
  const s = state();
  if (s.count === 0) {
    const current = target.style.overflow;
    // 'hidden' at rest can only be a leftover from a previous stuck lock (nothing else sets it), so
    // never adopt it as the value to restore — treat it as the default and self-heal.
    s.saved = current === 'hidden' ? '' : current;
    target.style.overflow = 'hidden';
  }
  s.count += 1;
}

export function unlockScroll(target: ScrollLockTarget): void {
  const s = state();
  if (s.count === 0) return; // defensive: never underflow or restore when nothing is locked
  s.count -= 1;
  if (s.count === 0) {
    target.style.overflow = s.saved;
    s.saved = '';
  }
}

/** Test-only: reset the shared counter between cases. */
export function _resetScrollLock(): void {
  (globalThis as unknown as Record<string, LockState | undefined>)[KEY] = { count: 0, saved: '' };
}
