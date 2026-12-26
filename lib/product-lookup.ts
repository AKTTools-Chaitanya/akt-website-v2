import { cache } from 'react';
import { getProductBySlug } from './api';

/** The product page's lookup. Its layout, metadata and body all need the product; `cache` makes them share one call per visit. */
export const findProduct = cache(getProductBySlug);
