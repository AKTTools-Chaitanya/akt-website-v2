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
        /* The hero is the LCP element. It lives inside `container-x` (max-width 1280 minus the
           responsive side padding px-4/6/8), so its rendered width never exceeds ~1216px — the old
           `100vw / 1280px` over-stated it and made DPR-1 desktops fetch the 1280 bucket instead of
           1200. These container-accurate sizes let next/image pick the smallest sufficient source at
           every breakpoint (DPR still honoured, so retina is unchanged) — fewer pixels to optimize
           and download, no visual/crop change. (The residual cold LCP is the next/image optimizer
           transforming a remote image on first hit; see the PR — that is cache/CDN/origin bound.) */
        sizes="(min-width:1280px) 1216px, (min-width:1024px) calc(100vw - 64px), (min-width:640px) calc(100vw - 48px), calc(100vw - 32px)"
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
