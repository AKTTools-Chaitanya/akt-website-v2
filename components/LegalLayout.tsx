import Link from 'next/link';
import type { ReactNode } from 'react';
import { POLICY_LINKS } from '@/lib/legal';

/** Consistent server-rendered shell for the info/policy pages: breadcrumb, title, prose, cross-links. */
export function LegalLayout({ title, updated, intro, children }: { title: string; updated?: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="container-x py-8 lg:py-10">
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-brand">Home</Link>
        <span>/</span>
        <span className="text-ink">{title}</span>
      </nav>

      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink sm:text-3xl">{title}</h1>
        {updated && <p className="mt-1.5 text-[13px] text-ink-muted">Last updated: {updated}</p>}
        {intro && <div className="mt-4 text-[15px] leading-relaxed text-ink-soft">{intro}</div>}

        <div className="mt-6 space-y-6 text-[14.5px] leading-relaxed text-ink-soft">{children}</div>

        <div className="mt-12 border-t border-surface-border pt-6">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.1em] text-ink-muted">More information</h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
            {POLICY_LINKS.filter((l) => l.label.toLowerCase() !== title.toLowerCase()).map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-ink underline transition hover:text-brand">{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Section heading inside a legal page. */
export function H2({ children }: { children: ReactNode }) {
  return <h2 className="font-display text-lg font-bold tracking-[-0.01em] text-ink">{children}</h2>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-2">{children}</p>;
}

/** Bulleted list. */
export function UL({ children }: { children: ReactNode }) {
  return <ul className="mt-2 list-disc space-y-1.5 pl-5">{children}</ul>;
}

/**
 * A visible owner-review note. Used ONLY where the legacy source is missing, outdated or
 * contradictory — never to paper over invented facts. Kept subtle but legible.
 */
export function ReviewNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 rounded-lg border border-signal/30 bg-signal-soft/40 px-3.5 py-2.5 text-[13px] text-ink">
      <span className="font-semibold">Note for review:</span> {children}
    </p>
  );
}
