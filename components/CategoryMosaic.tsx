import Image from 'next/image';
import Link from 'next/link';
import { SectionHead } from './SectionHead';

export interface MosaicCard {
  title: string;
  href?: string;
  blurb?: string;
  /** Four image URLs: 1 lead + 3 supporting (a contact-sheet collage). */
  images: string[];
}

/** "Tools and Spare parts" → heading that names only the cards present (New App headingFor). */
function heading(titles: string[]): string {
  const [first, ...rest] = titles;
  if (!first) return 'Browse the catalogue';
  if (!rest.length) return first;
  const last = rest[rest.length - 1]!;
  const head = rest.slice(0, -1);
  return head.length ? `${first}, ${head.join(', ')} and ${last}` : `${first} and ${last}`;
}

/**
 * Browse the catalogue — the New App's CategoryMosaicSection: Tools and Spare parts as catalogue
 * entry points (not product shelves). Each card is an image collage (one lead + three supporting,
 * ruled by hairlines) above a title, blurb and a "Browse →" link. White card, hairline, radius xl.
 */
export function CategoryMosaic({ cards }: { cards: MosaicCard[] }) {
  const ready = cards.filter((c) => c.images.length >= 4);
  if (!ready.length) return null;

  return (
    <section className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow="Browse the catalogue" title={heading(ready.map((c) => c.title))} />
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ready.map((c) => (
          <Link key={c.title} href={c.href ?? '/categories'} className="group flex items-stretch gap-3 rounded-card border border-surface-border bg-surface p-3 transition hover:border-brand/40 sm:gap-5 sm:p-5">
            <div className="grid aspect-square w-[42%] shrink-0 grid-cols-[1.4fr_1fr] gap-1.5 sm:w-[46%] sm:gap-2">
              <Frame src={c.images[0]!} alt={c.title} lead />
              <div className="grid grid-rows-3 gap-1.5 sm:gap-2">
                {c.images.slice(1, 4).map((u, i) => (
                  <Frame key={`${u}-${i}`} src={u} alt="" />
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center">
              <p className="font-display text-[16px] font-bold leading-tight text-ink sm:text-xl">{c.title}</p>
              {c.blurb && <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink-soft sm:text-[14px]">{c.blurb}</p>}
              <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-ink transition group-hover:text-brand sm:text-sm">
                Browse {c.title.toLowerCase()}
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Frame({ src, alt, lead = false }: { src: string; alt: string; lead?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-[8px] border border-surface-border bg-surface">
      {src ? (
        <Image src={src} alt={alt} fill sizes={lead ? '120px' : '70px'} className="object-contain p-1.5" />
      ) : null}
    </div>
  );
}
