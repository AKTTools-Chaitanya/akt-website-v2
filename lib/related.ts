import type { Product } from './types';
import { inStock } from './price';

const SHOWN = 5;

/**
 * "Related products" on a product page: only what a customer can buy, by the rule the card itself uses, and never
 * the product of the page. `stock_message` ("Coming Soon") is left out of it, as on the card: stock decides.
 */
export function relatedProducts(list: Product[] | null | undefined, currentId: Product['pro_id']): Product[] {
  return (list ?? []).filter((p) => inStock(p) && Number(p.pro_id) !== Number(currentId)).slice(0, SHOWN);
}
