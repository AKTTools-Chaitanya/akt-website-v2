import { fetchJson, toProduct, type NormalizedSection } from './home';
import type { Product } from './types';

/**
 * The full Back in Stock and Hot Selling lists, from `api-app-home-list`: the home rails' own rules and
 * order, page by page. The home row and page 1 of "See all" use the same cached answer, so they match.
 * Any failure, or the list switched off on the server, gives null: the home page then keeps the products
 * `api-app-home` sent and links to no list page.
 */
export const LIST_PAGE_SIZE = 20;

export interface ListTab {
  /** The `api-app-home` section showing the start of this list. */
  section: string;
  group: string;
  label: string;
  path: string;
}
export interface HomeList {
  type: 'back_in_stock' | 'hot_selling';
  title: string;
  description: string;
  tabs: ListTab[];
}

export const BACK_IN_STOCK: HomeList = {
  type: 'back_in_stock',
  title: 'Back in Stock',
  description: 'Mobile and laptop repair tools and spare parts that have returned to stock at AKTTOOLS, newest first.',
  tabs: [
    { section: 'back_in_stock_tools', group: 'tools', label: 'Tools', path: '/collections/back-in-stock' },
    { section: 'back_in_stock_spare', group: 'spare', label: 'Spare Parts', path: '/collections/back-in-stock/spare-parts' },
  ],
};
export const HOT_SELLING: HomeList = {
  type: 'hot_selling',
  title: 'Hot Selling',
  description: 'The mobile and laptop repair tools and spare parts selling most at AKTTOOLS in the last 30 days.',
  tabs: [
    { section: 'hot_selling_tools', group: 'tools', label: 'Tools', path: '/collections/hot-selling' },
    { section: 'hot_selling_spare', group: 'spare', label: 'Spare Parts', path: '/collections/hot-selling/spare-parts' },
    { section: 'hot_selling_stencil', group: 'stencil', label: 'Stencil & IC', path: '/collections/hot-selling/stencil-ic' },
  ],
};

export interface ListPage {
  products: Product[];
  hasMore: boolean;
}

export async function getListPage(list: HomeList, tab: ListTab, page = 1): Promise<ListPage | null> {
  const raw = await fetchJson(`api-app-home-list?type=${list.type}&group=${tab.group}&page=${page}&limit=${LIST_PAGE_SIZE}`, 5000);
  const items = raw?.status === true ? raw.data?.items : null;
  if (!Array.isArray(items)) return null;
  return { products: items.map(toProduct).filter((p) => p.pro_url && Number(p.pro_id)), hasMore: raw.data.has_more === true };
}

/** Back in Stock rows get up to 20 products; both sections get their "See all" page. Only where the list answered. */
export async function withFullLists(sections: NormalizedSection[]): Promise<NormalizedSection[]> {
  return Promise.all(
    sections.map(async (s) => {
      for (const list of [BACK_IN_STOCK, HOT_SELLING]) {
        const tab = list.tabs.find((t) => t.section === s.key);
        if (!tab) continue;
        const full = await getListPage(list, tab);
        if (!full?.products.length) return s;
        return { ...s, seeAllHref: tab.path, ...(list === BACK_IN_STOCK ? { products: full.products } : {}) };
      }
      return s;
    }),
  );
}
