'use client';

import { useEffect } from 'react';
import { addRecentlyViewed, type RecentItem } from '@/lib/recently-viewed';

/** Records a product into the recently-viewed list on PDP mount (client, localStorage). */
export function RecentlyViewedTracker({ item }: { item: RecentItem }) {
  useEffect(() => {
    addRecentlyViewed(item);
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
