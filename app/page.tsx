import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { getHomeView } from '@/lib/home';
import { withFullLists } from '@/lib/home-lists';
import { getBrands } from '@/lib/catalog';
import { HeroBanner } from '@/components/HeroBanner';
import { WinterHero } from '@/components/WinterHero';
import { uiSnow } from '@/lib/theme';

// Homepage SEO — self-canonical + a descriptive, non-stuffed title/description. The root index does
// NOT receive the layout's "%s · Akinfo Tools" template (that applies only to child segments), so the
// brand is included here — brand queries (akinfotools / akt tools / ak info) dominate organic search.
// The global Organization / WebSite (SearchAction) / Store JSON-LD is emitted once in the root layout.
export const metadata: Metadata = buildMetadata({
  title: 'Akinfo Tools (AKT Tools) — Mobile & Laptop Repair Tools & Spare Parts',
  description:
    'Buy genuine mobile and laptop repair tools and spare parts at AKTTOOLS (Akinfo Tools) — microscopes, soldering and rework stations, OCA and screen machines, power supplies and more, from Mechanic, Sunshine, RELIFE, 2UUL and Quick. GST invoice, all-inclusive pricing, dispatched across India.',
  path: '/',
});
import { HomeSearch } from '@/components/HomeSearch';
import { SearchNames } from '@/components/MovingSearchText';
import { searchNames } from '@/lib/search-names';
import { HomeSections } from '@/components/HomeSections';
import { RecentlyViewed } from '@/components/RecentlyViewed';
import { LearnGrow } from '@/components/LearnGrow';
import { WhyShop } from '@/components/WhyShop';
import { AkInfoCta } from '@/components/AkInfoCta';
import { WhatsAppCard, WhatsAppLine } from '@/components/WhatsAppChannel';
import { SeoLinks } from '@/components/SeoLinks';

/**
 * Homepage — driven by the SHARED New App homepage API (api-app-home?v=1). Content sections and
 * their order come entirely from that one configuration (no second homepage config/API); the
 * website supplies only presentation: the approved search-first hero and the trust/WhatsApp
 * chrome, which are website-specific SEO/UX, not commerce data.
 *
 * ISR-cached and unauthenticated → personalised sections (buy_again / recently_viewed) are never
 * fetched or cached here (stripped in lib/home); they would be fetched client-side after sign-in.
 */
export const revalidate = 120;

export default async function Home() {
  // Both degrade instead of failing: no sections, or only the brands the home API sent.
  const [view, brands] = await Promise.all([
    getHomeView().then(async (v) => ({ ...v, sections: await withFullLists(v.sections) })),
    getBrands().catch(() => []),
  ]);

  // Banner → one-row Shop by Category → Shop by Brand → product shelves (HomeSections) → WhatsApp card,
  // then ALL descriptive / SEO link text at the very bottom (SeoLinks) — never between the sections.
  return (
    <>
      {/* The hero is an admin campaign image with no text heading, so the homepage had no <h1> — a
          SEO/a11y gap on the site's highest-traffic page. A visually-hidden h1 gives the document its
          single top-level heading (brand + value) without altering the hero's visual design. */}
      <h1 className="sr-only">AKT Tools — mobile &amp; laptop repair tools and genuine spare parts</h1>
      <WhatsAppLine />
      {/* Home's in-content search (mobile) — mirrors the New App's HomeSearch block. The mobile header
          carries no search on Home (lib/chrome), so this is the single, prominent Home search control. */}
      <SearchNames names={searchNames(view.sections)} />
      <HomeSearch />
      {uiSnow ? <WinterHero /> : <HeroBanner hero={view.hero} />}
      {/* "Order again" (the New App's buy_again section: the customer's paid history + View-all) is an
          admin-placed section — it renders inside HomeSections at its server-chosen position. Signed-in
          only; nothing for guests/empty. */}
      <HomeSections sections={view.sections} allBrands={brands} />
      {/* Recently viewed sits after the shelves, before Learn & Grow (the New App's admin placement). */}
      <RecentlyViewed />
      <LearnGrow />
      {/* The New App's closing pair (home/blocks.tsx): the "Our promise" trust row, then the AK Info
          training-institute card — so the website's Home closes on the same reassurance + brand the
          app does, instead of ending on SEO chrome. */}
      <WhyShop />
      <AkInfoCta />
      <WhatsAppCard />
      {/* All descriptive / SEO link text stays at the very bottom. */}
      <SeoLinks />
    </>
  );
}
