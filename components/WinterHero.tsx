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
  { src: 'microscope', alt: 'Trinocular microscope', w: 623, h: 589, x: 20.27, b: 32.69, dw: 46.62, mx: 48, mb: 25, mw: 45, back: true },
  { src: 'power-supply', alt: 'DC power supply', w: 553, h: 726, x: 75.95, b: 16.92, dw: 22.16, mx: 80, mb: 12, mw: 18 },
  { src: 'soldering-station', alt: 'Soldering station', w: 912, h: 733, x: 0, b: 13.08, dw: 26.49, mx: 1, mb: 17, mw: 24 },
  { src: 'hot-air-station', alt: 'Hot air station', w: 732, h: 663, x: 19.73, b: 5, dw: 32.16, mx: 14, mb: 6, mw: 33 },
  { src: 'bench-supply', alt: 'Bench power supply', w: 730, h: 589, x: 49.46, b: 6.15, dw: 31.35, mx: 51, mb: 5, mw: 30 },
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
              <Image src={`/festive/${t.src}.webp`} alt={t.alt} width={t.w} height={t.h} priority sizes="(max-width: 639px) 48vw, 345px" />
              {!t.back && <i className="wh-bank" />}
            </div>
          ))}
        </div>
        <SnowFall variant="hero" />
        <div className="wh-text">
          <p className="wh-title">
            Every repair<br />starts with<br /><span>Akinfo Tools.</span>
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
