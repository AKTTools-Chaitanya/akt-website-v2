/**
 * Shared homepage (api-app-home?v=1) — the SAME configuration and data the New App renders.
 *
 * This is the thin-BFF adaptation layer for the homepage. It does three browser-facing jobs ONLY:
 *   1. Fetch the shared, unauthenticated homepage API (SSR/ISR-safe — no token).
 *   2. Validate the envelope and map the New App's section/item shapes to the view-model the
 *      website's existing (approved) components already consume. No prices, discounts, eligibility
 *      or any commerce logic are computed here — it is pure shape adaptation.
 *   3. Map New App navigation intents (`target` / `see_all`) to website URLs.
 *
 * It creates NO second homepage configuration and NO second homepage API. Section ORDER and section
 * CONTENT come entirely from the shared API; the website only chooses how each section is presented.
 */
import { z } from 'zod';
import { config, categoryUrl, brandUrl, searchUrl } from './config';
import type { Product, HomeCategory, HomeBrand } from './types';

// ---- Raw shared-API envelope (kept permissive; the PHP response is loose) ------------------------

const IntentSchema = z
  .object({
    type: z.string(),
    id: z.union([z.number(), z.string()]).optional(),
    q: z.string().optional(),
    slug: z.string().optional(),
    group: z.union([z.number(), z.string()]).optional(),
    url: z.string().optional(),
  })
  .passthrough();

const SectionSchema = z
  .object({
    key: z.string(),
    id: z.union([z.number(), z.string()]).optional(),
    title: z.string().nullish(),
    subtitle: z.string().nullish(),
    variant: z.string().nullish(),
    ends_at: z.string().nullish(),
    max_items: z.union([z.number(), z.string()]).nullish(),
    see_all: IntentSchema.nullish(),
    items: z.array(z.record(z.string(), z.unknown())).default([]),
  })
  .passthrough();

const HomeEnvelopeSchema = z.object({
  status: z.boolean().optional(),
  data: z
    .object({
      v: z.union([z.number(), z.string()]).optional(),
      generated_at: z.string().optional(),
      sections: z.array(SectionSchema).default([]),
    })
    .optional(),
});

type RawItem = Record<string, unknown>;
type Intent = z.infer<typeof IntentSchema>;

// ---- Normalized view model the page/components consume -------------------------------------------

export type HomeSectionKind =
  | 'hero'
  | 'categories'
  | 'brands'
  | 'products'
  | 'banner'
  /** A positional placeholder for the admin-placed "Order again" (buy_again) rail. Carries no products
   *  (it is filled client-side, per-customer); it exists only to honour the admin's enable + position. */
  | 'order_again'
  /** Admin's one-line notice strip (shared `announcement` section) — icon · text · optional chevron. */
  | 'announcement'
  | 'other';

export interface AnnouncementView {
  text: string;
  ctaLabel?: string;
  /** Internal destination (intentHref); external URL targets resolve to undefined, like every other
   *  home section, so the strip is a plain notice unless the admin points it at an in-site target. */
  href?: string;
}

export interface BannerView {
  id: string;
  image: string;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  href?: string;
}

export interface NormalizedSection {
  /** Stable render key = `${key}:${index}` — tolerates duplicate section keys and never relies on section id. */
  renderKey: string;
  key: string;
  kind: HomeSectionKind;
  title?: string;
  subtitle?: string;
  variant?: string;
  /** buy_again / recently_viewed — must NOT be baked into the shared ISR cache. */
  personalised: boolean;
  /** Admin's `max_items` for the section (currently only the `order_again` placeholder reads it). */
  max?: number;
  seeAllHref?: string;
  products?: Product[];
  categories?: HomeCategory[];
  brands?: HomeBrand[];
  banners?: BannerView[];
  announcement?: AnnouncementView;
}

export interface HomeView {
  generatedAt?: string;
  /** Admin-controlled hero campaign (image/title/cta) from the shared `hero` section, adapted into
   *  the website's search-first hero presentation. Undefined → the hero falls back to its static design. */
  hero?: BannerView;
  sections: NormalizedSection[];
}

const PERSONALISED_KEYS = new Set(['buy_again', 'recently_viewed']);

// ---- Category/subcategory id → slug (category items carry only an id, never a slug) --------------

interface SlugMaps {
  cat: Map<string, string>;
  subcat: Map<string, string>;
  subsub: Map<string, string>;
}

async function fetchJson(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${config.apiBase}/${path}`, { next: { revalidate: 300 } });
    if (!res.ok) {
      // Observable, not silent: upstream reachable but unhealthy. The page still degrades gracefully.
      console.error(`[home] ${path} → upstream ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    // Network/parse failure (also the CI-build case where no live service exists).
    console.error(`[home] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function loadSlugMaps(): Promise<SlugMaps> {
  const maps: SlugMaps = { cat: new Map(), subcat: new Map(), subsub: new Map() };
  const tree = (await fetchJson('api-categories-relationship'))?.data?.categories;
  if (!Array.isArray(tree)) return maps;
  for (const c of tree) {
    if (c?.category_id && c?.category_slug) maps.cat.set(String(c.category_id), String(c.category_slug));
    for (const s of c?.Subcategories ?? []) {
      if (s?.subcategory_id && s?.subcategory_slug) maps.subcat.set(String(s.subcategory_id), String(s.subcategory_slug));
      for (const ss of s?.Subsubcategories ?? []) {
        if (ss?.subsubcategory_id && ss?.subsubcategory_slug) maps.subsub.set(String(ss.subsubcategory_id), String(ss.subsubcategory_slug));
      }
    }
  }
  return maps;
}

// ---- Intent → website URL (navigation adaptation only) ------------------------------------------

function intentHref(intent: Intent | null | undefined, maps: SlugMaps, fallbackLabel?: string): string | undefined {
  if (!intent || !intent.type) return undefined;
  const id = intent.id != null ? String(intent.id) : undefined;
  switch (intent.type) {
    case 'search':
      return intent.q ? searchUrl(intent.q) : undefined;
    case 'new-arrivals':
      return '/collections/new-arrivals';
    case 'deals':
    case 'discount':
      return '/collections/deals';
    case 'hot_selling': // every group (tools, spare parts, stencil) is on this one page
      return '/collections/best-sellers';
    case 'back_in_stock': // no list page exists for it
      return undefined;
    case 'category': {
      const slug = id ? maps.cat.get(id) : undefined;
      return slug ? categoryUrl(slug) : fallbackLabel ? searchUrl(fallbackLabel) : undefined;
    }
    case 'subcategory': {
      const slug = id ? maps.subcat.get(id) ?? maps.subsub.get(id) : undefined;
      return slug ? categoryUrl(slug) : fallbackLabel ? searchUrl(fallbackLabel) : undefined;
    }
    case 'brand':
      return intent.slug ? brandUrl(intent.slug) : fallbackLabel ? searchUrl(fallbackLabel) : undefined;
    case 'url':
      return typeof intent.url === 'string' && intent.url.startsWith('/') ? intent.url : undefined;
    default:
      return fallbackLabel ? searchUrl(fallbackLabel) : undefined;
  }
}

// ---- Item adapters: shared-API item shape → the website's existing view types --------------------

const str = (v: unknown): string => (v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Looks like a product rail item? (price/mrp present) */
function isProductItem(it: RawItem): boolean {
  return 'price' in it || 'mrp' in it || 'pro_id' in it;
}

export function toProduct(it: RawItem): Product {
  const price = num(it.price);
  const mrp = num(it.mrp) || price;
  return {
    // Map the shared-API shape onto the view type the existing ProductCard already consumes.
    pro_id: (it.id as number | string) ?? '',
    pro_name: str(it.name),
    pro_url: str(it.slug),
    pro_image: str(it.thumb),
    pro_description: '',
    pro_actual_price: mrp, // MRP (strikethrough)
    pro_discounted_price: price, // what the customer pays
    // curated rails are in stock: when the quantity is omitted, assume just enough to buy (the minimum order)
    qty: it.qty != null ? num(it.qty) : Math.max(1, num(it.min_order)),
    stock_message: (it.stock_message as string | null) ?? null,
    min_order: it.min_order != null ? num(it.min_order) : undefined,
    max_order: it.max_order != null ? num(it.max_order) : undefined,
    // The step, under the API's own name: only the card's wording reads it (lib/pack-label).
    jump: it.jump != null ? num(it.jump) : undefined,
  };
}

function toCategory(it: RawItem, maps: SlugMaps): HomeCategory | null {
  const title = str(it.title) || str(it.name);
  const target = (it.target ?? null) as Intent | null;
  // Resolve the id → slug so the existing CategoryShowcase (which builds categoryUrl(slug)) links correctly.
  const id = target?.id != null ? String(target.id) : it.id != null ? String(it.id) : undefined;
  let slug: string | undefined;
  if (target?.type === 'subcategory' && id) slug = maps.subcat.get(id) ?? maps.subsub.get(id);
  else if (target?.type === 'category' && id) slug = maps.cat.get(id);
  else if (id) slug = maps.subcat.get(id) ?? maps.cat.get(id);
  if (!slug) return null; // skip rather than emit a broken /product-category/ link
  return { id: (it.id as number | string) ?? id ?? '', title, slug, image: str(it.image), image_path: undefined };
}

function toBrand(it: RawItem): HomeBrand | null {
  const slug = str(it.slug);
  if (!slug) return null;
  return {
    brand_id: (it.id as number | string) ?? '',
    brand_name: str(it.name),
    slug,
    brand_image: str(it.logo),
    brand_image_path: undefined,
  };
}

function toBanner(it: RawItem, maps: SlugMaps): BannerView {
  const target = (it.target ?? null) as Intent | null;
  return {
    id: str(it.id),
    image: str(it.image),
    title: str(it.title) || undefined,
    subtitle: str(it.subtitle) || undefined,
    ctaLabel: str(it.cta_label) || undefined,
    href: intentHref(target, maps, str(it.title)),
  };
}

// ---- Section classification ---------------------------------------------------------------------

export function classify(key: string, items: RawItem[]): HomeSectionKind {
  if (key === 'hero') return 'hero';
  if (key === 'categories') return 'categories';
  if (key === 'brands') return 'brands';
  if (key === 'announcement') return 'announcement';
  const first = items[0];
  if (!first) return 'other';
  if (isProductItem(first)) return 'products';
  if ('logo' in first || 'products' in first) return 'brands';
  if ('target' in first && !('price' in first)) return 'categories';
  if ('image' in first) return 'banner';
  return 'other';
}

// ---- Public entry -------------------------------------------------------------------------------

/**
 * Fetch + adapt the shared homepage. UNAUTHENTICATED by design, so personalised sections
 * (buy_again / recently_viewed) always come back empty and are additionally filtered out here —
 * nothing personalised can ever enter the shared ISR cache. Returns an empty view on any failure
 * so the page degrades gracefully (CI builds, upstream hiccups).
 */
export async function getHomeView(): Promise<HomeView> {
  const [raw, maps] = await Promise.all([fetchJson('api-app-home?v=1'), loadSlugMaps()]);
  const parsed = HomeEnvelopeSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.data) {
    // Distinguish "upstream down" (raw null — already logged in fetchJson) from "upstream returned
    // an unexpected shape" (raw present but unparseable), which is the more urgent signal.
    if (raw != null) console.error('[home] api-app-home returned an unexpected shape — rendering empty homepage');
    return { sections: [] };
  }

  const { generated_at, sections } = parsed.data.data;
  const out: NormalizedSection[] = [];
  let hero: BannerView | undefined;

  sections.forEach((s, index) => {
    const personalised = PERSONALISED_KEYS.has(s.key);

    // buy_again: keep ONLY the admin's positional placeholder — no products, so nothing personalised
    // enters the shared ISR cache. The admin section row is the on/off switch AND the position (as in
    // the New App); the rail itself is filled client-side (/api/buy-again, no-store) and self-hides for
    // guests / empty history. `recently_viewed` (and any other personalised key) is still dropped here.
    if (s.key === 'buy_again') {
      const max = Math.max(1, Number(s.max_items) || 10);
      out.push({
        renderKey: `${s.key}:${index}`,
        key: s.key,
        kind: 'order_again',
        title: s.title ?? undefined,
        personalised: true,
        max,
      });
      return;
    }
    // Defence-in-depth: never render personalised sections from the shared (anonymous) ISR fetch.
    if (personalised) return;

    const items = (s.items ?? []) as RawItem[];
    const kind = classify(s.key, items);
    // No title here: searching for a section's own name ("Hot Selling - Tools") finds unrelated products.
    // Without a true list page the section simply has no "See all".
    const seeAllHref = intentHref(s.see_all as Intent | null, maps);
    const base = {
      renderKey: `${s.key}:${index}`,
      key: s.key,
      kind,
      title: s.title ?? undefined,
      subtitle: s.subtitle ?? undefined,
      variant: s.variant ?? undefined,
      personalised,
      seeAllHref,
    };

    if (kind === 'products') {
      const products = items.map(toProduct).filter((p) => p.pro_url && Number(p.pro_id));
      if (products.length) out.push({ ...base, products });
    } else if (kind === 'categories') {
      const categories = items.map((it) => toCategory(it, maps)).filter((c): c is HomeCategory => !!c);
      if (categories.length) out.push({ ...base, categories });
    } else if (kind === 'brands') {
      const brands = items.map(toBrand).filter((b): b is HomeBrand => !!b);
      if (brands.length) out.push({ ...base, brands });
    } else if (kind === 'hero') {
      // Admin-controlled hero campaign → fed to the website's hero presentation (adapt, not suppress).
      // Kept OUT of `sections` so it is rendered once (by the hero), never duplicated as a banner.
      const banners = items.map((it) => toBanner(it, maps)).filter((b) => b.image);
      if (banners.length && !hero) hero = banners[0];
    } else if (kind === 'banner') {
      // Non-hero promotional/banner sections → admin merchandising, rendered in-flow.
      const banners = items.map((it) => toBanner(it, maps)).filter((b) => b.image);
      if (banners.length) out.push({ ...base, banners });
    } else if (kind === 'announcement') {
      // Admin's one-line notice strip (New App AnnouncementSection). The text lives on items[0].text
      // (the legacy adapter mirrors `title` into it); an empty text means the admin left it blank, so
      // nothing renders. The CTA target follows the same intentHref rule as every other section.
      const a = items[0] as RawItem | undefined;
      const text = str(a?.text ?? a?.title).trim();
      if (text) {
        out.push({
          ...base,
          announcement: {
            text,
            ctaLabel: str(a?.cta_label).trim() || undefined,
            href: intentHref((a?.target ?? null) as Intent | null, maps, text),
          },
        });
      }
    }
    // 'other' → skip (unknown section shape; the New App may add sections the website can't present yet)
  });

  return { generatedAt: generated_at, hero, sections: out };
}
