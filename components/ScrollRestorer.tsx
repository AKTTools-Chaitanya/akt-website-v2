'use client';

import { useEffect } from 'react';

/**
 * Scroll restoration for the App Router.
 *
 * With the listing's loading boundary removed, the previous page's content is present immediately on a
 * Back/Forward (no skeleton, full height), so a SINGLE restore after one paint frame is enough — no
 * polling, no setTimeout, no repeated correction. We own restoration (`scrollRestoration = 'manual'`),
 * save scrollY per history entry (keyed by Next's `history.state.key`), and re-apply it once on popstate.
 * Forward (push) navigations are left to Next, which scrolls to top, so this never fights a push.
 */
export function ScrollRestorer() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { history.scrollRestoration = 'manual'; } catch { /* older browsers */ }
    const pos = new Map<string, number>();
    const keyOf = () => ((window.history.state as { key?: string } | null)?.key) || window.location.href;
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => pos.set(keyOf(), window.scrollY)); };
    window.addEventListener('scroll', onScroll, { passive: true });
    const onPop = () => {
      const y = pos.get(keyOf());
      if (typeof y === 'number') requestAnimationFrame(() => window.scrollTo(0, y));
    };
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('popstate', onPop); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
