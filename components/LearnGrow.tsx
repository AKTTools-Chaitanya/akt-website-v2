import Image from 'next/image';
import { SectionHead } from './SectionHead';

/**
 * Learn & Grow — the New App's guides block (shellContent LEARN): two real articles from AKT's own
 * blog, each a 16:9 featured image + a badge (GUIDE / BUYING GUIDE), the title, and a red "Read →".
 * The content is website-specific (SEO), and links out to the existing akinfotools.com blog.
 */
const LEARN = {
  title: 'Learn & Grow',
  allHref: 'https://akinfotools.com/blog',
  cards: [
    {
      title: '7 best mobile repair tools you need in 2026',
      badge: 'Guide',
      href: 'https://akinfotools.com/blog/7-best-mobile-repair-tools-you-need-in-2026',
      image: 'https://akinfotools.com/assets/blog/blog_20260913_149d838a78de7227.png',
    },
    {
      title: 'Microscopes for mobile repairing: trinocular & stereo',
      badge: 'Buying guide',
      href: 'https://akinfotools.com/blog/microscopes-for-mobile-repairing-trinocular-stereo-microscopes-2026',
      image: 'https://akinfotools.com/assets/blog/blog_20260915_298820842d4c44d7.png',
    },
  ],
};

export function LearnGrow() {
  return (
    <section className="container-x mt-10 sm:mt-12">
      <SectionHead eyebrow="Guides" title={LEARN.title} seeAllHref={LEARN.allHref} seeAllLabel="See all" />
      {/* Mobile: two compact vertical cards (image on top). Desktop: horizontal cards (image left,
          copy right) so the row stays short instead of two tall, bulky blocks. */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5">
        {LEARN.cards.map((c) => (
          <a
            key={c.href}
            href={c.href}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col overflow-hidden rounded-card border border-surface-border bg-surface transition hover:border-brand/40 sm:flex-row"
          >
            <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden bg-surface-alt sm:aspect-auto sm:w-[42%] sm:self-stretch">
              <Image src={c.image} alt={c.title} fill sizes="(max-width:640px) 48vw, 240px" className="object-cover transition duration-300 group-hover:scale-[1.02]" />
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-3 sm:gap-2 sm:p-4">
              <span className="w-fit rounded-full border border-surface-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-soft sm:px-2.5 sm:py-1 sm:text-[11px]">{c.badge}</span>
              <p className="line-clamp-2 text-[13px] font-bold leading-snug text-ink sm:text-[15px]">{c.title}</p>
              <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[13px] font-bold text-brand">
                Read
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
