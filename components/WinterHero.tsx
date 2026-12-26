import type { CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { SnowFall } from './SnowFall';

/**
 * The winter homepage hero (seasonal, see lib/theme). It stands in for the admin campaign image only
 * while the snow is on; afterwards <HeroBanner> shows the admin's hero again. Positions are a share
 * of the tool group: x / b / w on desktop, mx / mb / mw on phones. The page keeps its own sr-only h1.
 */
const TOOLS = [
  { src: 'microscope', alt: 'Trinocular microscope', w: 623, h: 589, x: 35, b: 27, dw: 40, mx: 49, mb: 27, mw: 37, back: true },
  { src: 'power-supply', alt: 'DC power supply', w: 553, h: 726, x: 80, b: 14, dw: 18.5, mx: 82, mb: 9, mw: 16 },
  { src: 'soldering-station', alt: 'Soldering station', w: 912, h: 733, x: 0, b: 11, dw: 21, mx: 2, mb: 9, mw: 22 },
  { src: 'hot-air-station', alt: 'Hot air station', w: 732, h: 663, x: 16, b: 5, dw: 28, mx: 21, mb: 5, mw: 31 },
  { src: 'bench-supply', alt: 'Bench power supply', w: 730, h: 589, x: 52, b: 6, dw: 28, mx: 53, mb: 5, mw: 30 },
];

export function WinterHero() {
  return (
    <section className="container-x pt-3 sm:pt-5">
      <div className="winter-hero">
        <div className="wh-tools">
          {TOOLS.map((t) => (
            <div
              key={t.src}
              className="wh-tool"
              style={{ aspectRatio: `${t.w}/${t.h}`, '--x': `${t.x}%`, '--b': `${t.b}%`, '--w': `${t.dw}%`, '--mx': `${t.mx}%`, '--mb': `${t.mb}%`, '--mw': `${t.mw}%` } as CSSProperties}
            >
              {!t.back && <><i className="wh-shade" /><i className="wh-contact" /></>}
              <Image src={`/festive/${t.src}.webp`} alt={t.alt} width={t.w} height={t.h} priority sizes="(max-width: 639px) 40vw, 240px" />
              {!t.back && <i className="wh-bank" />}
            </div>
          ))}
        </div>
        <SnowFall variant="hero" />
        <div className="wh-text">
          <p className="wh-title">
            Every repair starts with<br /><span>Akinfo Tools.</span>
          </p>
          <p className="wh-sub">Mobile and laptop repair tools and spare parts, all in one place.</p>
          <Link href="/categories" className="wh-cta">
            Shop now
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        </div>
      </div>
    </section>
  );
}
