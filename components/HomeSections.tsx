import { Fragment } from 'react';
import type { NormalizedSection } from '@/lib/home';
import { firstImage } from '@/lib/price';
import { ProductRail } from './ProductRail';
import { CategoryShowcase } from './CategoryShowcase';
import { BrandRibbon } from './BrandRibbon';
import { PromoBanner } from './PromoBanner';
import { HotSellingRail, BackInStockTabs, type ProductTab } from './TabbedProducts';
import { CategoryMosaic, type MosaicCard } from './CategoryMosaic';

/**
 * Renders the shared homepage sections in API order, using the New App's presentation — and, like
 * the app's composeRows, COLLAPSES related sections into the app's richer patterns:
 *   • hot_selling_* → one tabbed "Hot Selling" (Tools / Spare Parts / Stencil & IC)
 *   • back_in_stock_* → one tabbed "Back in Stock" (Tools / Spare Parts)
 *   • products_by_category (Tools, Spare parts) → the "Browse the catalogue" editorial mosaic
 * Each collapsed group renders once, at the position of its first member; server order is otherwise
 * untouched. The hero is handled upstream; personalised sections are stripped in lib/home.
 */
const EYEBROW: Record<string, string> = { deals: 'Deals', latest_products: 'New', best_sellers: 'Popular' };
const HOT_LABEL: Record<string, string> = { hot_selling_tools: 'Tools', hot_selling_spare: 'Spare Parts', hot_selling_stencil: 'Stencil & IC' };
const BIS_LABEL: Record<string, string> = { back_in_stock_tools: 'Tools', back_in_stock_spare: 'Spare Parts' };
const MOSAIC_BLURB: Record<string, string> = {
  Tools: 'Microscopes, power supplies, separators and measuring instruments.',
  'Spare parts': 'OCA glass, touch screens, flex cables and ICs.',
};

const isHot = (s: NormalizedSection) => s.key.startsWith('hot_selling');
const isBis = (s: NormalizedSection) => s.key.startsWith('back_in_stock');
const isMosaic = (s: NormalizedSection) => s.key === 'products_by_category';

export function HomeSections({ sections, orderAgain }: { sections: NormalizedSection[]; orderAgain?: React.ReactNode }) {
  const hot = sections.filter(isHot);
  const bis = sections.filter(isBis);
  const mosaic = sections.filter(isMosaic);
  const hotAt = sections.findIndex(isHot);
  const bisAt = sections.findIndex(isBis);
  const mosaicAt = sections.findIndex(isMosaic);
  // "Order again" is placed right AFTER New Arrivals (latest_products). If the home config has no
  // New Arrivals section, it falls to the end of the shelves instead of disappearing.
  const newArrivalsAt = sections.findIndex((s) => s.kind === 'products' && s.key === 'latest_products');

  // Always the three fixed Hot Selling categories (New App HOT_CATEGORIES), filled from whichever
  // the API sent — so Tools / Spare Parts / Stencil & IC tabs are present even where a group is empty.
  const hotBySrc = new Map(hot.map((s) => [s.key, s]));
  const hotTabs: ProductTab[] = (['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil'] as const).map((k) => ({
    key: k,
    label: HOT_LABEL[k]!,
    products: hotBySrc.get(k)?.products ?? [],
    viewAllHref: hotBySrc.get(k)?.seeAllHref ?? '/collections/best-sellers',
  }));
  const bisTabs: ProductTab[] = bis.map((s) => ({ key: s.key, label: BIS_LABEL[s.key] ?? s.title ?? 'Tools', products: s.products ?? [], viewAllHref: s.seeAllHref }));
  const mosaicCards: MosaicCard[] = mosaic.map((s) => ({
    title: s.title ?? 'Browse',
    href: s.seeAllHref,
    blurb: MOSAIC_BLURB[s.title ?? ''],
    images: (s.products ?? []).map((p) => firstImage(String(p.pro_image))).filter(Boolean).slice(0, 4),
  }));

  return (
    <>
      {sections.map((s, i) => {
        if (isHot(s)) return i === hotAt ? <HotSellingRail key="hot-selling" tabs={hotTabs} /> : null;
        if (isBis(s)) return i === bisAt ? <BackInStockTabs key="back-in-stock" tabs={bisTabs} /> : null;
        if (isMosaic(s)) return i === mosaicAt ? <CategoryMosaic key="catalogue-mosaic" cards={mosaicCards} /> : null;

        switch (s.kind) {
          case 'categories':
            return <CategoryShowcase key={s.renderKey} title={s.title} categories={s.categories} seeAllHref="/categories" />;
          case 'brands':
            return <BrandRibbon key={s.renderKey} title={s.title} brands={s.brands} seeAllHref={s.seeAllHref ?? '/categories#brands'} />;
          case 'products':
            return (
              <Fragment key={s.renderKey}>
                <ProductRail title={s.title ?? 'Featured'} eyebrow={EYEBROW[s.key]} products={s.products} viewAllHref={s.seeAllHref} />
                {s.key === 'latest_products' ? orderAgain : null}
              </Fragment>
            );
          case 'banner':
            return <PromoBanner key={s.renderKey} banners={s.banners} />;
          default:
            return null;
        }
      })}
      {/* Fallback: if there is no New Arrivals section, "Order again" still appears — after the shelves. */}
      {newArrivalsAt === -1 ? orderAgain : null}
    </>
  );
}
