import type { NormalizedSection } from './home';
import type { Product } from './types';

/**
 * Best Sellers: the first products of the three Hot Selling groups on one page. Nothing on the home page
 * opens it (each tab has its own full list, lib/home-lists); it stays for old links and the footer.
 */
export const BEST_SELLERS = {
  /** Home sections shown on the page, in this order. */
  keys: ['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil'],
  title: 'Best Sellers',
  description: 'The mobile & laptop repair tools and genuine spare parts our customers buy most at AKTTOOLS.',
  path: '/collections/best-sellers',
};

/** The products of the given home sections, section by section, each product once. */
export function sectionProducts(keys: string[], sections: Pick<NormalizedSection, 'key' | 'products'>[]): Product[] {
  const all = keys.flatMap((k) => sections.filter((s) => s.key === k).flatMap((s) => s.products ?? []));
  return [...new Map(all.map((p) => [String(p.pro_id), p])).values()];
}
