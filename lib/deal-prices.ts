import { getProductsByIds } from './api';
import type { Product } from './types';

const LOOKUP_LIMIT_MS = 1500;

/**
 * Give products the catalogue's current prices, including a running Bumper Deal, when their source leaves the
 * deal out (the shared search index, related products). One cached lookup, about 30 ms from the server.
 * If it fails or is slow, the products keep the price they came with, so a listing never waits on a deal price.
 * The photo comes from the catalogue too: the search index changes unusual spaces in file names, which breaks the link.
 */
export async function withDealPrices(products: Product[]): Promise<Product[]> {
  if (!products.length) return products;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rows = await Promise.race([
    getProductsByIds(products.map((p) => Number(p.pro_id))).catch(() => []),
    new Promise<Product[]>((resolve) => { timer = setTimeout(() => resolve([]), LOOKUP_LIMIT_MS); }),
  ]);
  clearTimeout(timer);
  const byId = new Map(rows.filter((r) => Number(r.pro_actual_price) > 0 || Number(r.pro_discounted_price) > 0).map((r) => [Number(r.pro_id), r]));
  return products.map((p) => {
    const now = byId.get(Number(p.pro_id));
    if (!now) return p;
    const { pro_actual_price, pro_discounted_price, campaign_price } = now;
    return { ...p, pro_actual_price, pro_discounted_price, campaign_price, pro_image: now.pro_image || p.pro_image };
  });
}
