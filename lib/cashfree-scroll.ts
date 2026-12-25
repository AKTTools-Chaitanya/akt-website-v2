'use client';

/**
 * AKT-CFSCROLL — restore the page's scroll state after the Cashfree v3 `_modal` closes.
 *
 * ROOT CAUSE (proven from code + the deployed bundle; reported as a mobile "page cannot scroll after
 * Cashfree return" defect). The Cashfree v3 `_modal` (`@cashfreepayments/cashfree-js@1.0.7`, whose npm
 * bundle is ONLY a loader — the sheet script is fetched from Cashfree's CDN at runtime) locks
 * background scroll on `document.body` while the sheet is open, and restores it only via the SDK's OWN
 * close. V2 dismisses the hosted `_modal` by REMOVING its `#cashfree-modal-container`
 * (lib/checkout-nav.ts `closeCashfreeModal` — the only supported dismissal, since the hosted `_modal`
 * exposes no `close()`/`onClose`), which never runs the SDK's restore. So on every Back / UPI-app
 * round-trip / recovery dismissal the body is left scroll-locked until a full reload. V2 has NO
 * body-scroll writer of its own on the payment path (only `lib/scroll-lock.ts`, used by Sheets, which
 * the Cashfree flow never invokes), so nothing else undoes the SDK's lock.
 *
 * THE FIX (a precise undo, NOT a blanket `overflow:auto` override). Snapshot the body + html
 * scroll-affecting INLINE properties the instant BEFORE the sheet opens, while they are at rest, then
 * restore exactly those values whenever the sheet is torn down or the page is restored from bfcache.
 * Restoring only this property set leaves CSS custom properties (e.g. `--app-header-h` on <html>) and
 * every other inline style untouched, so it cannot fight the app's own layout and it self-heals a body
 * left stuck by an earlier excursion.
 *
 * Pure + DOM-injectable (the `*FromDom` wrappers pass `document.body.style` /
 * `document.documentElement.style`; tests pass plain objects), so the capture/restore contract is
 * unit-tested without a DOM. The snapshot lives on `globalThis` (not a module `let`) so it survives a
 * dev Fast-Refresh re-evaluation and a bfcache restore (which keeps the JS heap) — the same robustness
 * guarantee as `lib/scroll-lock.ts`.
 */

export type StyleMap = Record<string, string>;

/**
 * Every inline property a background scroll-lock could plausibly set: `overflow*` (the common case),
 * `position`/`top`/`left`/`right`/`bottom`/`width`/`height` (the iOS `position:fixed` technique),
 * `touchAction`/`overscrollBehavior` (gesture suppression) and `paddingRight` (scrollbar-gap
 * compensation). Restoring just these is enough to unstick the page on any of those techniques.
 */
const LOCK_PROPS = [
  'overflow', 'overflowX', 'overflowY',
  'position', 'top', 'left', 'right', 'bottom',
  'width', 'height',
  'touchAction', 'overscrollBehavior', 'paddingRight',
] as const;

interface Snapshot { body: StyleMap; html: StyleMap; }

const KEY = '__aktCashfreeScroll__';
function slot(): { snap: Snapshot | null } {
  const g = globalThis as unknown as Record<string, { snap: Snapshot | null } | undefined>;
  return (g[KEY] ??= { snap: null });
}

function read(style: StyleMap): StyleMap {
  const out: StyleMap = {};
  for (const p of LOCK_PROPS) out[p] = style[p] ?? '';
  return out;
}
function write(style: StyleMap, saved: StyleMap): void {
  for (const p of LOCK_PROPS) style[p] = saved[p] ?? '';
}

/**
 * Snapshot the at-rest scroll styles just before the Cashfree sheet opens. NO-OP if a snapshot is
 * already held, so a second launch (or a stray call) can never capture the SDK's own locked state as
 * the "rest" value — the earliest, unlocked snapshot is preserved until it is restored.
 */
export function captureCashfreeScroll(body: StyleMap, html: StyleMap): void {
  const s = slot();
  if (s.snap) return;
  s.snap = { body: read(body), html: read(html) };
}

/**
 * Restore the snapshot taken by {@link captureCashfreeScroll} and clear it. IDEMPOTENT: a no-op when
 * no snapshot is held, so it is safe to call on every teardown/return path and more than once.
 */
export function restoreCashfreeScroll(body: StyleMap, html: StyleMap): void {
  const s = slot();
  if (!s.snap) return;
  write(body, s.snap.body);
  write(html, s.snap.html);
  s.snap = null;
}

/** DOM wrapper: snapshot `document.body` + `document.documentElement`. Safe off-DOM (SSR). */
export function captureCashfreeScrollFromDom(): void {
  if (typeof document === 'undefined' || !document.body) return;
  captureCashfreeScroll(
    document.body.style as unknown as StyleMap,
    document.documentElement.style as unknown as StyleMap,
  );
}

/** DOM wrapper: restore `document.body` + `document.documentElement`. Safe off-DOM (SSR). */
export function restoreCashfreeScrollFromDom(): void {
  if (typeof document === 'undefined' || !document.body) return;
  restoreCashfreeScroll(
    document.body.style as unknown as StyleMap,
    document.documentElement.style as unknown as StyleMap,
  );
}

/** Test-only helpers. */
export function _hasCashfreeScrollSnapshot(): boolean { return slot().snap !== null; }
export function _resetCashfreeScroll(): void { slot().snap = null; }
