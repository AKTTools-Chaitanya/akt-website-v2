'use client';

import { track, type AnalyticsItem } from '@/lib/gtm';
import { useTrackOnce } from '@/lib/analytics';

/**
 * Fires GA4 `view_item` exactly once when a PDP mounts. Rendered by the (server) product page with a
 * fully server-resolved item (id/name/price + brand/category names), so the richest payload is sent
 * without a client round-trip. The ref-guarded useTrackOnce prevents duplicate sends on re-render.
 */
export function ViewItemTracker({ item }: { item: AnalyticsItem }) {
  useTrackOnce(true, () => track.viewItem(item));
  return null;
}
