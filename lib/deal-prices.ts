import { getProductsByIds } from './api';
import type { Product } from './types';

/**
 * Add the running Bumper Deal price to products from a source that leaves it out (the shared search index,
 * related products). One cached catalogue lookup for the products `needsLookup` picks; a failed lookup keeps
 * the products as they came, so a listing never breaks over a deal price.
 */
export async function withDealPrices(products: Product[], needsLookup: (p: Product) => boolean = () => true): Promise<Product[]> {
  const ids = products.filter(needsLookup).map((p) => Number(p.pro_id));
  if (!ids.length) return products;
  const rows = await getProductsByIds(ids).catch(() => []);
  const deals = new Map(rows.filter((r) => Number(r.campaign_price) > 0).map((r) => [Number(r.pro_id), r.campaign_price]));
  return deals.size
    ? products.map((p) => (deals.has(Number(p.pro_id)) ? { ...p, campaign_price: deals.get(Number(p.pro_id)) } : p))
    : products;
}
