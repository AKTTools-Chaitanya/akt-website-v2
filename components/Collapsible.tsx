'use client';

import { useState } from 'react';

/**
 * A section that is EXPANDED on desktop (≥lg) and COLLAPSED on mobile, closed by default. Used for the
 * home-page SEO link blocks so they stay in the page (mobile-first indexing) without becoming a wall
 * of text on a phone — the heading is a tap target on mobile, a plain heading on desktop.
 */
export function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t border-surface-border pt-4 first:border-t-0 first:pt-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-1 text-left lg:pointer-events-none"
      >
        <h2 className="text-[15px] font-bold text-ink lg:text-[17px]">{title}</h2>
        <svg className={`h-4 w-4 text-ink-muted transition lg:hidden ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div className={`${open ? 'block' : 'hidden'} pt-2 lg:block`}>{children}</div>
    </section>
  );
}
