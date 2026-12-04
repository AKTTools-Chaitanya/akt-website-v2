'use client';

import { useEffect } from 'react';
import { addRecentlyViewedId } from '@/lib/recently-viewed';

/** Records a product id into the recently-viewed list on PDP mount (client, localStorage). */
export function RecentlyViewedTracker({ productId }: { productId: number }) {
  useEffect(() => {
    addRecentlyViewedId(productId);
  }, [productId]);
  return null;
}
