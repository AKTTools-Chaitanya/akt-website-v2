import type { ReactNode } from 'react';
import Link from 'next/link';

/** Shared section heading (New App SectionHeader): optional eyebrow, h2 title, optional subtitle, ink "View All →". */
export function SectionHead({
  eyebrow,
  title,
  subtitle,
  seeAllHref,
  seeAllLabel = 'See all',
  arrows,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  seeAllHref?: string;
  seeAllLabel?: string;
  /** Row arrows, shown just before the link. */
  arrows?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="text-eyebrow font-bold uppercase text-ink-soft">{eyebrow}</div>}
        <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">{title}</h2>
        {subtitle && <p className="mt-1 text-[12px] leading-tight text-ink-soft">{subtitle}</p>}
      </div>
      {(arrows || seeAllHref) && (
        <div className="flex shrink-0 items-center gap-3">
          {arrows}
          {seeAllHref && (
            <Link href={seeAllHref} className="inline-flex shrink-0 items-center gap-1 pb-1 text-[13px] font-bold text-ink transition hover:text-brand">
              {seeAllLabel}
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
