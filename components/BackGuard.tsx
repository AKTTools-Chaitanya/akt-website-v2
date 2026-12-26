'use client';

import { useEffect, useRef } from 'react';
import { HOME_PATH, HOME_FLOOR_MARKER, ROOTED_KEY, shouldSeedHomeGuard } from '@/lib/back-nav';

/**
 * AKT-BACKNAV — the web "only Home exits" back model (New-App exitGuard parity). Mounted once in the
 * root layout; runs per full page load.
 *
 * On a deep/external entry (a WhatsApp Custom Tab, a shared link, a typed URL, a fresh tab) the browser
 * history is just `[landing]`, so the first Back leaves the browser. Here we seed a Home floor BENEATH
 * the landing page so the first Back stays in-app and lands on Home, and only Home — with nothing
 * beneath — closes the tab. In-app navigation keeps its own natural history (Checkout → Cart → Home),
 * so Back there is unchanged; this only adds the missing Home floor under an external landing.
 *
 * MECHANISM (verified against Next 14 App Router on staging, 2026-12-24): a popstate onto a foreign
 * (non-Next) history state does NOT re-render in the App Router — Next syncs the URL but leaves the page
 * stale — so a bare seeded entry cannot be relied on to "show Home". Instead we MARK the seeded floor
 * and, when Back lands on it, do a real navigation to Home (`location.replace`, so the stack collapses to
 * `[Home]` and the next Back exits). The seed itself is pure history manipulation (replaceState the floor
 * at '/', pushState the real page back on top with its original Next state) so the landing page never
 * flashes or reloads on ENTRY — only the eventual Back-to-Home is a real navigation, which is expected.
 *
 * This REPLACES the removed checkout-only AKT-UPIRETURN3 form guard, which hard-routed every Back to
 * /cart. Back now pops to the real parent everywhere, and only Home exits.
 */
export function BackGuard() {
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || typeof window === 'undefined') return;
    ran.current = true; // once per page load; also guards React StrictMode's double-invoke

    let alreadyRooted = false;
    try { alreadyRooted = sessionStorage.getItem(ROOTED_KEY) === '1'; } catch { /* storage blocked */ }
    const seed = shouldSeedHomeGuard({
      path: window.location.pathname,
      referrer: document.referrer,
      origin: window.location.origin,
      alreadyRooted,
      historyLength: window.history.length,
    });
    try { sessionStorage.setItem(ROOTED_KEY, '1'); } catch { /* ignore */ }
    if (!seed || typeof window.history?.pushState !== 'function') return;

    const target = window.location.pathname + window.location.search + window.location.hash;
    const landingState = window.history.state; // Next's state for the landing route — carried back on top
    try {
      window.history.replaceState({ [HOME_FLOOR_MARKER]: true }, '', HOME_PATH);
      window.history.pushState(landingState, '', target);
    } catch {
      return; // history blocked (sandbox) — leave Back unguarded (the pre-fix behaviour)
    }

    const onPop = () => {
      const st = window.history.state as Record<string, unknown> | null;
      if (st && st[HOME_FLOOR_MARKER]) {
        // Back reached the seeded floor → render REAL Home (a foreign-state popstate leaves stale
        // content) and collapse the stack to [Home] so the next Back exits — exactly "only Home exits".
        window.location.replace(HOME_PATH);
      }
    };
    window.addEventListener('popstate', onPop);
    // No cleanup: this guard must outlive React re-renders for the whole page life. The listener is
    // discarded when a Home navigation reloads the page, and the component never unmounts (root layout).
  }, []);

  return null;
}
