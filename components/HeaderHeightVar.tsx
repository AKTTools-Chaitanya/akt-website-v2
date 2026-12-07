'use client';

import { useEffect } from 'react';

/**
 * Keeps the `--app-header-h` CSS variable equal to the sticky site header's real rendered height.
 *
 * The mobile header's height varies by route (search pill vs none vs the live input) and by viewport,
 * and it changed when the central mobile chrome shrank it — which left listing sticky offsets
 * hard-coded to a stale value (`top-[124px]`), so the pinned filter row no longer sat flush under the
 * header (an 8px gap that let page content peek through on scroll — audit finding F4). Measuring the
 * header once and on every resize, and feeding the result to the offset + `scroll-padding-top`, means
 * those consumers track the header instead of a magic number.
 *
 * Rendered inside <header>; it finds its own `<header>` ancestor so it needs no ref plumbing.
 */
export function HeaderHeightVar() {
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--app-header-h', `${Math.round(header.getBoundingClientRect().height)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(header);
    window.addEventListener('orientationchange', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', apply);
    };
  }, []);
  return null;
}
