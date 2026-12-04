import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { getHomeView } from '@/lib/home';
import { HeroBanner } from '@/components/HeroBanner';

// Homepage SEO — self-canonical + a descriptive, non-stuffed title/description. The root index does
// NOT receive the layout's "%s · AKTTOOLS" template (that applies only to child segments), so the
// brand is included here — brand queries (akinfotools / akt tools / ak info) dominate organic search.
// The global Organization / WebSite (SearchAction) / Store JSON-LD is emitted once in the root layout.
export const metadata: Metadata = buildMetadata({
  title: 'AKTTOOLS — Mobile & Laptop Repair Tools & Genuine Spare Parts',
  description:
    'Buy genuine mobile and laptop repair tools and spare parts at AKTTOOLS (Akinfo Tools) — microscopes, soldering and rework stations, OCA and screen machines, power supplies and more, from Mechanic, Sunshine, RELIFE, 2UUL and Quick. GST invoice, all-inclusive pricing, dispatched across India.',
  path: '/',
});
import { HomeSections } from '@/components/HomeSections';
import { BuyAgain } from '@/components/BuyAgain';
import { RecentlyViewed } from '@/components/RecentlyViewed';
import { LearnGrow } from '@/components/LearnGrow';
import { Newsletter } from '@/components/Newsletter';
import { SeoLinks } from '@/components/SeoLinks';
import { WhatsAppBar } from '@/components/WhatsAppBar';

/**
 * Homepage — driven by the SHARED New App homepage API (api-app-home?v=1). Content sections and
 * their order come entirely from that one configuration (no second homepage config/API); the
 * website supplies only presentation: the approved search-first hero and the trust/newsletter
 * chrome, which are website-specific SEO/UX, not commerce data.
 *
 * ISR-cached and unauthenticated → personalised sections (buy_again / recently_viewed) are never
 * fetched or cached here (stripped in lib/home); they would be fetched client-side after sign-in.
 */
export const revalidate = 120;

export default async function Home() {
  const view = await getHomeView(); // degrades to an empty section list on any upstream failure

  // Banner → one-row Shop by Category → Shop by Brand → product shelves (HomeSections) → newsletter,
  // then ALL descriptive / SEO link text at the very bottom (SeoLinks) — never between the sections.
  return (
    <>
      <HeroBanner hero={view.hero} />
      {/* "Order again" — the New App's Buy-again section: the customer's paid history (recent first) with
          a View-all to the full list. Signed-in only; renders nothing for guests/empty, so the guest
          home is untouched. Placed high so repeat buyers see it first. */}
      <BuyAgain />
      <HomeSections sections={view.sections} />
      {/* Recently viewed sits after the shelves, before Learn & Grow (the New App's admin placement).
          Per-viewer, device ids + live prices; renders nothing when empty. */}
      <RecentlyViewed />
      <LearnGrow />
      <Newsletter />
      {/* All descriptive / SEO link text stays at the very bottom. */}
      <SeoLinks />
      <WhatsAppBar />
    </>
  );
}
