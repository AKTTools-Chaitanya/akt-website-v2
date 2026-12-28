import type { HomeBrand } from './types';

/** Entries in the brand list that are not brands, and one brand with no products (27 Dec 2026). */
const NOT_SHOWN = new Set(['other', 'combo offer', 'refurbished', 'black stencil']);
const key = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** Homepage brands: the admin's chosen ones first, then every other brand once. Works from the chosen ones alone when `all` is empty (the call failed). */
export function homepageBrands(chosen: HomeBrand[] | undefined, all: HomeBrand[]): HomeBrand[] {
  const seen = new Set<string>();
  return [...(chosen ?? []), ...all].filter((b) => {
    const name = key(b.brand_name);
    if (!b.slug || !name || NOT_SHOWN.has(name)) return false;
    const ids = [`id:${key(b.brand_id)}`, `slug:${key(b.slug)}`];
    if (ids.some((i) => seen.has(i))) return false;
    ids.forEach((i) => seen.add(i));
    return true;
  });
}
