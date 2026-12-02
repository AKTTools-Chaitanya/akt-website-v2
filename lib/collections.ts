/**
 * Named curated collections → the EXISTING shared `api-app-home` section key that already carries
 * that product set (verified live: hot_selling_tools / latest_products / deals). No second config,
 * no new backend. Consumed by `app/collections/[slug]/page.tsx` and covered by unit tests.
 */
export interface CollectionDef {
  key: string;
  title: string;
  description: string;
}

export const COLLECTIONS: Record<string, CollectionDef> = {
  'best-sellers': {
    key: 'hot_selling_tools',
    title: 'Best Sellers',
    description: 'The mobile & laptop repair tools and genuine spare parts our customers buy most at AKTTOOLS.',
  },
  'new-arrivals': {
    key: 'latest_products',
    title: 'New Arrivals',
    description: 'The latest repair tools and genuine spare parts, just added to AKTTOOLS.',
  },
  deals: {
    key: 'deals',
    title: "Today's Deals",
    description: 'Live discounts on mobile & laptop repair tools and spare parts at AKTTOOLS.',
  },
};

export function getCollection(slug: string): CollectionDef | undefined {
  return COLLECTIONS[slug];
}
