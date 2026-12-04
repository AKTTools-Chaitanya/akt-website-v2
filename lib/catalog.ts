import { unstable_cache } from 'next/cache';
import { config, taxonomyUrl } from './config';
import { mediaUrl } from './media';

/**
 * Resolves storefront listing slugs → Meilisearch filters + SEO metadata, using the existing
 * react-api category tree / brand list (cached). PHP untouched; this is pure read + map.
 */
const TTL = 600; // 10 min ISR on catalog taxonomy

async function apiGet(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${config.apiBase}/${path}`, { next: { revalidate: TTL } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Form-encoded POST to a react-api endpoint. `api-category-subcategories` (the endpoint that carries
 * per-subcategory images) is POST-only — a GET returns `{"":"Unknown method"}`. Next does not cache
 * POST in the Data Cache, so callers wrap this in `unstable_cache` for ISR.
 */
async function apiPostForm(path: string, body: Record<string, string | number>): Promise<any | null> {
  try {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) form.set(k, String(v));
    const res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface Brand {
  brand_id: string;
  brand_name: string;
  slug: string;
  brand_image?: string;
  brand_image_path?: string;
}
export interface CategoryMeta {
  cat_id: string;
  cat_name: string;
  slug: string;
  seo_title?: string;
  seo_description?: string;
  cat_image?: string;
  /** Resolved absolute category image URL (img_path + cat_image), or '' when the row carries no file. */
  image?: string;
}
interface TreeSub {
  subcategory_id: string;
  subcategory_name: string;
  subcategory_slug: string;
  Subsubcategories?: { subsubcategory_id: string; subsubcategory_name: string; subsubcategory_slug: string }[];
}
interface TreeCat {
  category_id: string;
  category_name: string;
  category_slug: string;
  Subcategories?: TreeSub[];
}

export async function getBrands(): Promise<Brand[]> {
  const d = await apiGet('api-brands');
  return d?.data?.brands ?? (Array.isArray(d?.data) ? d.data : []);
}
export async function getCategoriesMeta(): Promise<CategoryMeta[]> {
  const d = await apiGet('api-categories');
  // `data` is `{ categories, img_path }`; merchandiser order (cat_id ASC) is preserved as returned.
  const base: string = d?.data?.img_path ?? '';
  const rows: any[] = Array.isArray(d?.data) ? d.data : (d?.data?.categories ?? []);
  return rows.map((r) => ({ ...r, image: mediaUrl(base, r?.cat_image) })) as CategoryMeta[];
}
async function getCategoryTree(): Promise<TreeCat[]> {
  const d = await apiGet('api-categories-relationship');
  return d?.data?.categories ?? [];
}

/**
 * Per-subcategory images, keyed by scat_id, from the existing `POST api-category-subcategories`
 * endpoint (the same source the New App's browse rail uses — no new backend). `limit: 1` keeps the
 * embedded product page to one row (17 KB vs 84 KB) since we only want the rail's images here.
 *
 * ORDERING NOTE: this endpoint returns rows in scat_id-DESC order, which is the REVERSE of the
 * authoritative merchandiser order that `api-categories-relationship` (and the live website) use.
 * So it is consumed ONLY as an id→image map and merged onto the relationship-ordered rail — never
 * as an ordering source. Verified 2026-12-03: relationship order == website order; POST order == reversed.
 *
 * Wrapped in unstable_cache because Next does not cache POST responses in the Data Cache.
 */
export function getSubcategoryImages(categoryId: number): Promise<Record<number, string>> {
  return unstable_cache(
    async () => {
      const d = await apiPostForm('api-category-subcategories', { category_id: categoryId, limit: 1 });
      const base: string = d?.data?.img_path ?? '';
      const subs: any[] = d?.data?.subcategories ?? [];
      const map: Record<number, string> = {};
      for (const s of subs) {
        const id = Number(s?.scat_id);
        const img = mediaUrl(base, s?.scat_image);
        if (id && img) map[id] = img;
      }
      return map;
    },
    ['subcat-images', String(categoryId)],
    { revalidate: TTL, tags: ['catalog'] },
  )();
}

/**
 * Enrich a SubNav's items with their subcategory images (matched by scat_id), preserving the
 * relationship-endpoint ordering. Returns `{ subNav, hadImages }` so the caller can REPORT when the
 * image endpoint yielded nothing rather than silently shipping an image-less rail as a success.
 */
export async function withSubcategoryImages(subNav: SubNav): Promise<{ subNav: SubNav; hadImages: boolean }> {
  const images = await getSubcategoryImages(subNav.categoryId);
  const hadImages = Object.keys(images).length > 0;
  if (!hadImages) return { subNav, hadImages };
  return {
    subNav: { ...subNav, items: subNav.items.map((it) => ({ ...it, image: images[it.id] || it.image })) },
    hadImages,
  };
}

// ─── Navigation tree (mega-menu + mobile drill-down) ────────────────────────────────────────────
// The authoritative 3-level tree already drives resolveListing. The browse UI surfaces the TWO levels
// the shared `api-app-search` can actually filter (category → subcategory, via cat_id/scat_id). The
// 3rd level (sub-subcategory) is NOT exposed as a browse target here because the endpoint has no
// `sscat_id` param — surfacing it would imply a filter we can't apply (see the honest `noteWithin`
// on a directly-visited sub-subcategory page, and the separately-scoped `sscat_id` backend dependency).
// Ordering is PRESERVED from the API (merchandiser order) — not re-sorted.
export interface NavSubcategory {
  id: string;
  name: string;
  slug: string;
  href: string;
}
export interface NavCategory {
  id: string;
  name: string;
  slug: string;
  href: string;
  subcategories: NavSubcategory[];
}

export async function getCategoryNav(): Promise<NavCategory[]> {
  const tree = await getCategoryTree();
  return tree
    .filter((c) => c.category_name && c.category_slug)
    .map((c) => ({
      id: c.category_id,
      name: c.category_name,
      slug: c.category_slug,
      href: taxonomyUrl(c.category_slug),
      subcategories: (c.Subcategories ?? [])
        .filter((s) => s.subcategory_name && s.subcategory_slug)
        .map((s) => ({
          id: s.subcategory_id,
          name: s.subcategory_name,
          slug: s.subcategory_slug,
          href: taxonomyUrl(c.category_slug, s.subcategory_slug),
        })),
    }));
}

export type Crumb = { label: string; href: string };

/** A subcategory rail for a category/subcategory listing — the sibling subcategories of the parent
 *  category, each a correct scat_id-filtered destination. `activeSlug` is highlighted. */
export type SubNavItem = { id: number; name: string; slug: string; href: string; image?: string };
export interface SubNav {
  categoryName: string;
  /** The parent category id — used to fetch the rail's images (see withSubcategoryImages). */
  categoryId: number;
  /** "/product-category/<cat>" — the "All of <category>" destination. */
  allHref: string;
  /** slug of the subcategory currently shown (highlighted), if any. */
  activeSlug?: string;
  items: SubNavItem[];
}

function subNavFor(c: TreeCat, activeSlug?: string): SubNav | undefined {
  const items: SubNavItem[] = (c.Subcategories ?? [])
    .filter((s) => s.subcategory_name && s.subcategory_slug)
    .map((s) => ({
      id: Number(s.subcategory_id),
      name: s.subcategory_name,
      slug: s.subcategory_slug,
      href: taxonomyUrl(c.category_slug, s.subcategory_slug),
    }));
  if (items.length === 0) return undefined;
  return {
    categoryName: c.category_name,
    categoryId: Number(c.category_id),
    allHref: taxonomyUrl(c.category_slug),
    activeSlug,
    items,
  };
}

export interface ResolvedListing {
  kind: 'category' | 'subcategory' | 'subsubcategory' | 'brand';
  name: string;
  slug: string;
  filter: string; // Meili filter fragment (retained for the feed/sitemap path only)
  /** api-app-search listing pins — exactly one is set. The endpoint has cat_id/scat_id/brand_id but
   *  NO sub-subcategory param, so a sub-subcategory listing pins to its PARENT subcategory (scatId). */
  catId?: number;
  scatId?: number;
  brandId?: number;
  seoTitle?: string;
  seoDescription?: string;
  crumbs: Crumb[];
  /** The canonical (parent-qualified) path for this listing, regardless of which URL was visited —
   *  drives the canonical tag + the filter/sort base so duplicate single-segment variants consolidate. */
  canonicalPath: string;
  /** Sibling-subcategory rail for category/subcategory pages (undefined for brands / childless cats). */
  subNav?: SubNav;
  /** Honest notice on a sub-subcategory page: results are the PARENT subcategory's (no sscat_id filter). */
  noteWithin?: string;
}

/** Resolve /product-category/<segments…> → a listing spec. Returns null if the slug is unknown. */
export async function resolveListing(segments: string[]): Promise<ResolvedListing | null> {
  if (!segments.length) return null;

  // Brand: /product-category/popular-brands/<brandSlug>
  if (segments[0] === 'popular-brands' && segments[1]) {
    const brands = await getBrands();
    const b = brands.find((x) => x.slug === segments[1]);
    if (!b) return null;
    const self = `/product-category/popular-brands/${b.slug}`;
    return {
      kind: 'brand',
      name: b.brand_name,
      slug: b.slug,
      brandId: Number(b.brand_id) || undefined,
      filter: `brand_slug = "${b.slug}"`,
      seoTitle: `${b.brand_name} — Buy online`,
      canonicalPath: self,
      crumbs: [
        { label: 'Home', href: '/' },
        { label: b.brand_name, href: self },
      ],
    };
  }

  const tree = await getCategoryTree();
  const last = segments[segments.length - 1];

  // Top-level category
  const cat = tree.find((c) => c.category_slug === last);
  if (cat) {
    const meta = (await getCategoriesMeta()).find((c) => c.slug === last);
    const self = taxonomyUrl(last);
    return {
      kind: 'category',
      name: cat.category_name,
      slug: last,
      catId: Number(cat.category_id) || undefined,
      filter: `cat_slug = "${last}"`,
      // No brand suffix here — the layout's title template appends "· AKTTOOLS" (avoids a double brand).
      seoTitle: meta?.seo_title || cat.category_name,
      seoDescription: meta?.seo_description,
      canonicalPath: self,
      crumbs: [
        { label: 'Home', href: '/' },
        { label: cat.category_name, href: self },
      ],
      subNav: subNavFor(cat),
    };
  }

  // Subcategory / sub-subcategory
  for (const c of tree) {
    const catHref = taxonomyUrl(c.category_slug);
    for (const s of c.Subcategories ?? []) {
      if (s.subcategory_slug === last) {
        const self = taxonomyUrl(c.category_slug, last);
        return {
          kind: 'subcategory',
          name: s.subcategory_name,
          slug: last,
          scatId: Number(s.subcategory_id) || undefined,
          filter: `scat_slug = "${last}"`,
          seoTitle: `${s.subcategory_name} — ${c.category_name}`,
          canonicalPath: self,
          crumbs: [
            { label: 'Home', href: '/' },
            { label: c.category_name, href: catHref },
            { label: s.subcategory_name, href: self },
          ],
          subNav: subNavFor(c, last),
        };
      }
      for (const ss of s.Subsubcategories ?? []) {
        if (ss.subsubcategory_slug === last) {
          const subHref = taxonomyUrl(c.category_slug, s.subcategory_slug);
          const self = taxonomyUrl(c.category_slug, s.subcategory_slug, last);
          return {
            kind: 'subsubcategory',
            name: ss.subsubcategory_name,
            slug: last,
            // No sub-subcategory param on api-app-search → pin the PARENT subcategory (closest supported).
            scatId: Number(s.subcategory_id) || undefined,
            filter: `sscat_slug = "${last}"`,
            seoTitle: `${ss.subsubcategory_name} — ${c.category_name}`,
            canonicalPath: self,
            crumbs: [
              { label: 'Home', href: '/' },
              { label: c.category_name, href: catHref },
              { label: s.subcategory_name, href: subHref },
              { label: ss.subsubcategory_name, href: self },
            ],
            // Rail highlights the PARENT subcategory — the level the listing is actually filtered to.
            subNav: subNavFor(c, s.subcategory_slug),
            // Honest: the products are the whole parent subcategory, not narrowed to this finer level.
            noteWithin: `Showing all of ${s.subcategory_name} — “${ss.subsubcategory_name}” is a finer category we’re adding dedicated filtering for soon.`,
          };
        }
      }
    }
  }

  return null;
}
