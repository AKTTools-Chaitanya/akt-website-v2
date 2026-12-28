import { getCatalogueList } from './api';
import { firstImage } from './price';
import type { NormalizedSection } from './home';
import type { Product } from './types';

/**
 * The full lists behind the home rails, from the shared `api-products`: the New App's "See all" reads the
 * same lists, so both show the same products in the same order. The home row and page 1 of "See all" use
 * the same cached answer, so they match.
 * Any failure, or the lists switched off on the server, gives null: the home page then keeps the products
 * `api-app-home` sent and links to no list page it cannot fill.
 */
export const LIST_PAGE_SIZE = 20;

export interface ListTab {
  /** The `api-app-home` section showing the start of this list. */
  section: string;
  group?: string;
  label: string;
  path: string;
}
export interface HomeList {
  type: 'back_in_stock' | 'hot_selling' | 'new-arrivals' | 'deals';
  title: string;
  description: string;
  tabs: ListTab[];
  /** The home row shows page 1 of this list; otherwise it keeps the products the home API sent. */
  fillsRow: boolean;
}

export const LISTS: Record<string, HomeList> = {
  'hot-selling': {
    type: 'hot_selling',
    title: 'Hot Selling',
    description: 'The mobile and laptop repair tools and spare parts selling most at AKTTOOLS in the last 30 days.',
    fillsRow: true,
    tabs: [
      { section: 'hot_selling_tools', group: 'tools', label: 'Tools', path: '/collections/hot-selling' },
      { section: 'hot_selling_spare', group: 'spare', label: 'Spare Parts', path: '/collections/hot-selling/spare-parts' },
      { section: 'hot_selling_stencil', group: 'stencil', label: 'Stencil & IC', path: '/collections/hot-selling/stencil-ic' },
    ],
  },
  'back-in-stock': {
    type: 'back_in_stock',
    title: 'Back in Stock',
    description: 'Mobile and laptop repair tools and spare parts that have returned to stock at AKTTOOLS, newest first.',
    fillsRow: true,
    tabs: [
      { section: 'back_in_stock_tools', group: 'tools', label: 'Tools', path: '/collections/back-in-stock' },
      { section: 'back_in_stock_spare', group: 'spare', label: 'Spare Parts', path: '/collections/back-in-stock/spare-parts' },
    ],
  },
  'new-arrivals': {
    type: 'new-arrivals',
    title: 'New Arrivals',
    description: 'The latest repair tools and genuine spare parts, just added to AKTTOOLS.',
    fillsRow: true,
    tabs: [{ section: 'latest_products', label: 'New Arrivals', path: '/collections/new-arrivals' }],
  },
  deals: {
    type: 'deals',
    title: "Today's Deals",
    description: 'Live discounts on mobile & laptop repair tools and spare parts at AKTTOOLS.',
    fillsRow: false,
    tabs: [{ section: 'deals', label: 'Deals', path: '/collections/deals' }],
  },
};

export interface ListPage {
  products: Product[];
  total: number;
  totalPages: number;
}

/** Only what a card needs: the list rows also carry tags and more, which would weigh down the home page. */
function toCard(p: Product): Product {
  return {
    pro_id: p.pro_id,
    pro_name: p.pro_name,
    pro_url: p.pro_url,
    pro_image: firstImage(p.pro_image),
    pro_description: '',
    pro_actual_price: p.pro_actual_price,
    pro_discounted_price: p.pro_discounted_price,
    campaign_price: p.campaign_price,
    qty: p.qty,
    stock_message: p.stock_message ?? null,
    min_order: p.min_order,
    // The step, under the name the home rails use: only the card's wording reads it (lib/pack-label).
    jump: Number(p.jump_value) || undefined,
  };
}

/** null: the server answered without this page. undefined: it did not answer, so asking again only makes the customer wait. */
export async function getListPage(list: HomeList, tab: ListTab, page = 1): Promise<ListPage | null | undefined> {
  const r = await getCatalogueList({ type: list.type, group: tab.group, page, limit: LIST_PAGE_SIZE });
  return r && { products: r.products.map(toCard), total: r.total, totalPages: Math.ceil(r.total / LIST_PAGE_SIZE) };
}

/** Gives each home rail its "See all" page and, where the row shows the list, its first 20 products. */
export async function withFullLists(sections: NormalizedSection[]): Promise<NormalizedSection[]> {
  return Promise.all(
    sections.map(async (s) => {
      const list = Object.values(LISTS).find((l) => l.fillsRow && l.tabs.some((t) => t.section === s.key));
      const tab = list?.tabs.find((t) => t.section === s.key);
      if (!list || !tab) return s;
      const full = await getListPage(list, tab);
      return full ? { ...s, products: full.products, seeAllHref: tab.path } : s;
    }),
  );
}
