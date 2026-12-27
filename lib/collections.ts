import type { NormalizedSection } from './home';
import type { Product } from './types';

/**
 * Named curated collections → the EXISTING shared `api-app-home` section key that already carries
 * that product set (verified live: hot_selling_* / latest_products / deals). No second config,
 * no new backend. Consumed by `app/collections/[slug]/page.tsx` and covered by unit tests.
 */
export interface CollectionDef {
  /** Home sections shown on the page, in this order. */
  keys: string[];
  title: string;
  description: string;
}

export const COLLECTIONS: Record<string, CollectionDef> = {
  'best-sellers': {
    keys: ['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil'],
    title: 'Best Sellers',
    description: 'The mobile & laptop repair tools and genuine spare parts our customers buy most at AKTTOOLS.',
  },
  'new-arrivals': {
    keys: ['latest_products'],
    title: 'New Arrivals',
    description: 'The latest repair tools and genuine spare parts, just added to AKTTOOLS.',
  },
  deals: {
    keys: ['deals'],
    title: "Today's Deals",
    description: 'Live discounts on mobile & laptop repair tools and spare parts at AKTTOOLS.',
  },
};

/** The collection's products, section by section, each product once. */
export function collectionProducts(def: CollectionDef, sections: Pick<NormalizedSection, 'key' | 'products'>[]): Product[] {
  const all = def.keys.flatMap((k) => sections.filter((s) => s.key === k).flatMap((s) => s.products ?? []));
  return [...new Map(all.map((p) => [String(p.pro_id), p])).values()];
}

export function getCollection(slug: string): CollectionDef | undefined {
  return COLLECTIONS[slug];
}
