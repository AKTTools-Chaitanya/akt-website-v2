'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Meta Pixel SPA page-view tracker. The base pixel snippet (components/Analytics.tsx) fires the FIRST
 * PageView on load; this fires exactly one more PageView per in-app navigation, because the Meta Pixel
 * has no automatic single-page-app tracking. It skips the initial render (already counted by the base
 * snippet) so a page is never double-counted, and it no-ops when the pixel did not load (non-indexable
 * build, or the script blocked).
 *
 * GA4 is deliberately NOT handled here: GA4 Enhanced Measurement counts SPA history changes on its own,
 * so sending a manual GA4 page_view would double-count. See components/Analytics.tsx.
 *
 * usePathname only (never useSearchParams), so this stays a light client component and does NOT opt the
 * tree out of static rendering. For Meta a path change is the page-view unit, matching how the legacy
 * multi-page site counted views; query-only changes are covered for GA by Enhanced Measurement.
 */
export function RouteAnalytics() {
  const pathname = usePathname();
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return; // the base pixel snippet already sent the initial PageView
    }
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      window.fbq('track', 'PageView');
    }
  }, [pathname]);
  return null;
}
