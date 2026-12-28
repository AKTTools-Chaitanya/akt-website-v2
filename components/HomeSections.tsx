import { Fragment } from 'react';
import type { NormalizedSection } from '@/lib/home';
import type { HomeBrand } from '@/lib/types';
import { homepageBrands } from '@/lib/brands';
import { firstImage } from '@/lib/price';
import { ProductRail } from './ProductRail';
import { CategoryShowcase } from './CategoryShowcase';
import { BrandRibbon } from './BrandRibbon';
import { PromoBanner } from './PromoBanner';
import { TabbedProducts, type ProductTab } from './TabbedProducts';
import { CategoryMosaic, type MosaicCard } from './CategoryMosaic';
import { BuyAgain } from './BuyAgain';
import { AppCard } from './AppCard';
import { AnnouncementStrip } from './AnnouncementStrip';

/**
 * Renders the shared homepage sections in API order, using the New App's presentation — and, like
 * the app's composeRows, COLLAPSES related sections into the app's richer patterns:
 *   • hot_selling_* → one tabbed "Hot Selling" (Tools / Spare Parts / Stencil & IC)
 *   • back_in_stock_* → one tabbed "Back in Stock" (Tools / Spare Parts)
 *   • products_by_category (Tools, Spare parts) → the "Browse the catalogue" editorial mosaic
 * Each collapsed group renders once, at the position of its first member; server order is otherwise
 * untouched. The hero is handled upstream. The admin-placed "Order again" (buy_again) section arrives
 * as an `order_again` placeholder (lib/home) and renders the client-filled `<BuyAgain>` rail IN PLACE,
 * honouring the admin's enable + position; `recently_viewed` is stripped in lib/home.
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

export function HomeSections({ sections, allBrands = [] }: { sections: NormalizedSection[]; allBrands?: HomeBrand[] }) {
  const hot = sections.filter(isHot);
  const bis = sections.filter(isBis);
  const mosaic = sections.filter(isMosaic);
  const hotAt = sections.findIndex(isHot);
  const bisAt = sections.findIndex(isBis);
  const mosaicAt = sections.findIndex(isMosaic);

  // Always the three fixed Hot Selling categories (New App HOT_CATEGORIES), filled from whichever
  // the API sent — so Tools / Spare Parts / Stencil & IC tabs are present even where a group is empty.
  const hotBySrc = new Map(hot.map((s) => [s.key, s]));
  const hotTabs: ProductTab[] = (['hot_selling_tools', 'hot_selling_spare', 'hot_selling_stencil'] as const).map((k) => ({
    key: k,
    label: HOT_LABEL[k]!,
    products: hotBySrc.get(k)?.products ?? [],
    viewAllHref: hotBySrc.get(k)?.seeAllHref,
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
        if (isHot(s)) return i === hotAt ? <TabbedProducts key="hot-selling" id="hot-selling" eyebrow="Trending" title="Hot Selling" tabs={hotTabs} /> : null;
        if (isBis(s)) return i === bisAt ? <TabbedProducts key="back-in-stock" id="back-in-stock" eyebrow="Restocked" title="Back in Stock" subtitle="Products that returned to stock" tabs={bisTabs} /> : null;
        if (isMosaic(s)) return i === mosaicAt ? <CategoryMosaic key="catalogue-mosaic" cards={mosaicCards} /> : null;

        switch (s.kind) {
          case 'categories':
            return (
              <Fragment key={s.renderKey}>
                <CategoryShowcase title={s.title} categories={s.categories} seeAllHref="/categories" />
                {s.key === 'categories' && <AppCard />}
              </Fragment>
            );
          case 'brands':
            return <BrandRibbon key={s.renderKey} title={s.title} brands={homepageBrands(s.brands, allBrands)} seeAllHref="/brands" />;
          case 'products':
            if (s.key === 'latest_products') {
              const title = s.title ?? 'New Arrivals';
              return <TabbedProducts key={s.renderKey} id="new-arrivals" eyebrow={EYEBROW[s.key]} title={title} tabs={[{ key: s.key, label: title, products: s.products ?? [], viewAllHref: s.seeAllHref }]} />;
            }
            return <ProductRail key={s.renderKey} title={s.title ?? 'Featured'} eyebrow={EYEBROW[s.key]} products={s.products} viewAllHref={s.seeAllHref} />;
          // The admin-placed buy_again rail, rendered in its server-chosen position. Client-filled and
          // self-hiding (guests / empty history), so it stays absent unless the signed-in customer has
          // paid history — matching the New App, where the admin's section row is the switch.
          case 'order_again':
            return <BuyAgain key={s.renderKey} max={s.max} />;
          case 'banner':
            return <PromoBanner key={s.renderKey} banners={s.banners} />;
          case 'announcement':
            return s.announcement ? <AnnouncementStrip key={s.renderKey} announcement={s.announcement} /> : null;
          default:
            return null;
        }
      })}
    </>
  );
}
