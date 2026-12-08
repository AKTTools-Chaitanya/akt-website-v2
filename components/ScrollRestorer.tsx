'use client';

import { useEffect } from 'react';

/**
 * Scroll restoration for the App Router — restores the listing scroll position on Back/Forward with no
 * visible bounce, and without setTimeout/polling-based position correction.
 *
 * Two measured App-Router behaviours make naive restoration fail:
 *
 *  1. FORWARD nav (listing -> PDP) scrolls the window to 0 *while the URL is still the outgoing listing*
 *     (the reset fires ~10ms before `pushState` flips the URL). A plain save-on-scroll therefore
 *     clobbers the listing's saved position to 0, so there is nothing to restore on Back. We defer
 *     committing a scroll-to-0 and cancel it when a push/replaceState follows — i.e. we never persist a
 *     0 that is really a navigation reset, only a genuine user scroll to the top.
 *
 *  2. BACK/FORWARD re-renders the listing at scrollTop 0 and the router focuses its content container,
 *     which scrolls to the top *again* a few frames later. We own restoration (`scrollRestoration =
 *     'manual'`) and re-apply the saved position as soon as the content can hold it (driven by
 *     ResizeObserver/MutationObserver — layout events, not a timer loop). During that short window we
 *     also force the router's container `focus()` to `preventScroll`, which removes the reset entirely
 *     so the position lands in a single step with no 0 -> target flash. Any real user gesture (wheel,
 *     touch, pointer, key) aborts restoration immediately so we never fight the user.
 */
export function ScrollRestorer() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      history.scrollRestoration = 'manual';
    } catch {
      /* older browsers */
    }

    const pos = new Map<string, number>();
    const keyOf = () => (window.history.state as { key?: string } | null)?.key || window.location.href;

    // --- Save scrollY per history entry (clobber-safe) ------------------------------------------------
    let raf = 0;
    let pendingZeroKey: string | null = null;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const k = keyOf();
        const y = window.scrollY;
        if (y > 0) {
          pos.set(k, y);
          pendingZeroKey = null;
        } else {
          // Defer the 0: only persist it if no navigation (push/replaceState) follows within two frames.
          const mark = k;
          pendingZeroKey = mark;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (pendingZeroKey === mark && keyOf() === mark) pos.set(mark, 0);
            }),
          );
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    history.pushState = function pushState(...args: Parameters<History['pushState']>) {
      pendingZeroKey = null; // a nav is happening — discard any just-seen reset-to-0 for the old entry
      return origPush(...args);
    };
    history.replaceState = function replaceState(...args: Parameters<History['replaceState']>) {
      pendingZeroKey = null;
      return origReplace(...args);
    };

    // --- Restore on Back/Forward (bounce-free) --------------------------------------------------------
    const origFocus = HTMLElement.prototype.focus;
    let suppressFocusScroll = false;
    HTMLElement.prototype.focus = function focus(opts?: FocusOptions) {
      if (suppressFocusScroll) {
        try {
          return origFocus.call(this, { ...(opts || {}), preventScroll: true });
        } catch {
          return origFocus.call(this);
        }
      }
      return origFocus.call(this, opts as FocusOptions);
    };

    const gestureEvents: (keyof WindowEventMap)[] = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

    const onPop = () => {
      const target = pos.get(keyOf());
      if (typeof target !== 'number' || target <= 0) return; // nothing saved, or top — let the router be

      suppressFocusScroll = true;
      let stopped = false;
      let ro: ResizeObserver | null = null;
      let bodyRo: ResizeObserver | null = null;
      let mo: MutationObserver | null = null;
      let timer = 0;

      const stop = () => {
        if (stopped) return;
        stopped = true;
        suppressFocusScroll = false;
        ro?.disconnect();
        bodyRo?.disconnect();
        mo?.disconnect();
        gestureEvents.forEach((e) => window.removeEventListener(e, onUser, true));
        window.clearTimeout(timer);
      };
      const onUser = () => stop(); // the user took over — stop restoring immediately
      const apply = () => {
        if (stopped) return;
        const max = document.body.scrollHeight - window.innerHeight;
        if (max >= target && Math.abs(window.scrollY - target) > 2) window.scrollTo(0, target);
      };

      gestureEvents.forEach((e) => window.addEventListener(e, onUser, true));
      requestAnimationFrame(apply);
      ro = new ResizeObserver(apply);
      ro.observe(document.documentElement);
      bodyRo = new ResizeObserver(apply);
      bodyRo.observe(document.body);
      mo = new MutationObserver(apply);
      mo.observe(document.body, { childList: true, subtree: true });
      timer = window.setTimeout(stop, 700); // content has settled by now; bound the window
    };
    window.addEventListener('popstate', onPop);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPop);
      cancelAnimationFrame(raf);
      history.pushState = origPush;
      history.replaceState = origReplace;
      HTMLElement.prototype.focus = origFocus;
    };
  }, []);

  return null;
}
