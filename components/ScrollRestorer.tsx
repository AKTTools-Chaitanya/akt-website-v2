'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Scroll restoration for the App Router — restores the listing scroll position on Back/Forward with no
 * visible bounce, and without timing-based (setTimeout/polling) correction.
 *
 * SAVE — why not just save on scroll. A forward nav (listing -> PDP) scrolls the window to 0 *while the
 * URL is still the outgoing listing* (the reset fires before `pushState` flips the URL), so a plain
 * save-on-scroll persists 0 for the listing and there is nothing to restore on Back. The gap between
 * that reset and `pushState` is not reliably small — measured 14ms on a local build but 87ms through
 * the staging CDN — so any "ignore a 0 for N ms / frames" guard is fragile. Instead we snapshot the
 * true position on the *click that starts the navigation* (scrollY is still correct at click time) and
 * then BLOCK further saves until a real scroll gesture resumes them. The post-click reset can never
 * clobber the snapshot, independent of timing. A genuine scroll to the top is still saved as 0, because
 * the click snapshot captures wherever the user actually was.
 *
 * RESTORE — on Back/Forward the listing re-renders at scrollTop 0 and the router focuses its content
 * container, which scrolls to the top again a few frames later. We own restoration
 * (`scrollRestoration = 'manual'`) and re-apply the saved position as soon as the content can hold it
 * (ResizeObserver/MutationObserver — layout events, not a timer loop), while forcing the router's
 * container `focus()` to `preventScroll` during the short restore window so the reset is removed and
 * the position lands in ONE step with no 0 -> target flash. Any real user gesture aborts immediately.
 *
 * A page that was never scrolled has no saved position. Arriving there from ANOTHER page (Forward to a
 * product) means its top; without that it opened at the place where the list had been.
 */
export function ScrollRestorer() {
  const pathname = usePathname();
  const shown = useRef(pathname); // the page on screen; on Back/Forward the address changes before it does
  useEffect(() => { shown.current = pathname; }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      history.scrollRestoration = 'manual';
    } catch {
      /* older browsers */
    }

    const pos = new Map<string, number>();
    const keyOf = () => (window.history.state as { key?: string } | null)?.key || window.location.href;

    // --- Save (click-snapshot + block, timing-independent) --------------------------------------------
    let blocked = false; // true = don't persist scroll (a navigation-initiating click just happened)
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!blocked) pos.set(keyOf(), window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // A click may start a navigation; capture the real position NOW (before any route reset) and stop
    // saving until the user scrolls again. Capture phase so this runs before the router's own handler.
    const onClickCapture = () => {
      pos.set(keyOf(), window.scrollY);
      blocked = true;
    };
    document.addEventListener('click', onClickCapture, true);
    // A real scroll gesture means we are NOT mid-navigation — resume saving.
    const resume = () => {
      blocked = false;
    };
    window.addEventListener('wheel', resume, { passive: true, capture: true });
    window.addEventListener('touchmove', resume, { passive: true, capture: true });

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
      const target = pos.get(keyOf()) ?? 0;
      if (target <= 0 && window.location.pathname === shown.current) {
        blocked = false; // new entry, nothing to restore — allow saving again
        return;
      }

      blocked = true; // hold saves off while we drive the scroll back to `target`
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
        blocked = false;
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
      document.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('wheel', resume, true);
      window.removeEventListener('touchmove', resume, true);
      window.removeEventListener('popstate', onPop);
      cancelAnimationFrame(raf);
      HTMLElement.prototype.focus = origFocus;
    };
  }, []);

  return null;
}
