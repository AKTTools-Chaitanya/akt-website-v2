'use client';

import { useState, type ReactNode } from 'react';

/**
 * Product information — clean tabs on desktop, native `<details>` accordions on mobile. The panel
 * CONTENT is server-rendered and passed in (SSR, crawlable); this component only switches the active
 * desktop tab, so client JS stays minimal. All panels/accordions are present in the DOM (desktop
 * panels are `hidden`, not unmounted), so every section is in the server HTML for SEO/AI crawlers.
 * Empty sections are never passed in, so no empty tab is rendered.
 */
export function ProductInfoTabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(0);
  if (!tabs.length) return null;

  return (
    <div className="mt-12">
      {/* Desktop: tabs */}
      <div className="hidden lg:block">
        <div role="tablist" aria-label="Product information" className="flex gap-1 border-b border-surface-border">
          {tabs.map((t, i) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={
                'relative -mb-px px-5 py-3 text-sm font-semibold transition ' +
                (i === active ? 'text-ink' : 'text-ink-muted hover:text-ink-soft')
              }
            >
              {t.label}
              {i === active && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand" aria-hidden />}
            </button>
          ))}
        </div>
        {tabs.map((t, i) => (
          <div key={t.id} role="tabpanel" hidden={i !== active} className="max-w-3xl py-6">
            {t.content}
          </div>
        ))}
      </div>

      {/* Mobile: native accordions (zero JS) */}
      <div className="divide-y divide-surface-border border-y border-surface-border lg:hidden">
        {tabs.map((t, i) => (
          <details key={t.id} open={i === 0} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-semibold text-ink">
              {t.label}
              <svg className="h-4 w-4 text-ink-muted transition group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <div className="pb-5">{t.content}</div>
          </details>
        ))}
      </div>
    </div>
  );
}
