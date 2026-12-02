import { getHomeView } from '@/lib/home';
import { HeroBanner } from '@/components/HeroBanner';
import { HomeSections } from '@/components/HomeSections';
import { LearnGrow } from '@/components/LearnGrow';
import { WhyChoose } from '@/components/WhyChoose';
import { Newsletter } from '@/components/Newsletter';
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

  return (
    <>
      <HeroBanner hero={view.hero} />
      <HomeSections sections={view.sections} />
      <LearnGrow />
      <WhyChoose />
      <Newsletter />
      <WhatsAppBar />
    </>
  );
}
