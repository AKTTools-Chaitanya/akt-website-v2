import Link from 'next/link';
import Image from 'next/image';
import type { BannerView } from '@/lib/home';

/**
 * Hero — the SAME admin banner the New App shows (api-app-home `hero`), presented like a modern
 * storefront hero (Zepto-style): a full content-width, WIDE-and-SHORT rounded band on desktop so the
 * catalogue sits right beneath it, and the WHOLE banner at its natural ratio on mobile (which already
 * reads perfectly, like the app). On desktop the band is a centred crop that keeps the core message
 * (“Repair Smarter” + product + the Shop CTA); the secondary top label and bottom trust/logos row sit
 * outside the band.
 */
export function HeroBanner({ hero }: { hero?: BannerView }) {
  if (!hero?.image) return null;

  const banner = (
    <div className="relative aspect-[1080/600] w-full overflow-hidden rounded-[18px] border border-surface-border bg-surface sm:aspect-auto sm:h-[300px] lg:h-[360px]">
      {/* Mobile keeps the whole banner; on desktop a centred-upper crop frames the headline + Shop CTA. */}
      <Image
        src={hero.image}
        alt={hero.title ?? 'Campaign'}
        fill
        priority
        sizes="(max-width:1280px) 100vw, 1280px"
        className="object-cover object-center sm:object-[center_42%]"
      />
    </div>
  );

  return (
    <section className="container-x pt-3 sm:pt-5">
      {hero.href ? (
        <Link href={hero.href} className="block">
          {banner}
        </Link>
      ) : (
        banner
      )}
    </section>
  );
}
