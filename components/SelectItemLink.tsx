'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { track, type AnalyticsItem } from '@/lib/gtm';

/**
 * A product-card navigation link that fires GA4 `select_item` on click (the user picked this product
 * from a list). Keeps ProductCard a server component — only this thin wrapper is client. `listName`
 * (e.g. "New Arrivals", a search/category heading) is passed where known; it's optional in GA4.
 */
export function SelectItemLink({
  href,
  className,
  item,
  listName,
  children,
}: {
  href: string;
  className?: string;
  item: AnalyticsItem;
  listName?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => track.selectItem(item, listName)}>
      {children}
    </Link>
  );
}
