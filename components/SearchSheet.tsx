'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sheet } from '@/components/ui/Sheet';
import { SearchAutocomplete } from '@/components/SearchAutocomplete';

/**
 * Mobile search entry point. Tapping the trigger opens a bottom sheet with the live, autofocused
 * SearchAutocomplete (keyboard up, suggestions, submit → /search?q=…).
 *
 * Why a sheet and not a link to /search: the /search route redirects an EMPTY query to /categories
 * (SEO — it must not index blank search pages), so a plain link could never present a typable input.
 * This mirrors the New App's "tap search → search UI" while respecting the website's own routing.
 *
 * `pill` is the browse/Home affordance; `icon` is the PDP affordance (keeps the gallery high). The
 * sheet closes on any navigation (e.g. after submitting a query), so it never lingers over the results.
 */
export function SearchSheet({ variant }: { variant: 'pill' | 'icon' }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const armed = useRef(false);

  // Close on navigation. Every submission/suggestion lands on /search, so the pathname always changes
  // from the trigger's route (Home/browse/PDP) — usePathname alone is enough, and avoids the
  // useSearchParams() build-time CSR bail-out for this root-layout-rendered component. Skip mount.
  useEffect(() => {
    if (!armed.current) { armed.current = true; return; }
    setOpen(false);
  }, [pathname]);

  const glyph = (cls: string) => (
    <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );

  return (
    <>
      {variant === 'pill' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search tools, parts or brands"
          className="flex h-12 w-full items-center gap-3 rounded-2xl bg-surface-alt px-4 text-left text-[15px] text-ink-muted shadow-card transition active:bg-surface-strong"
        >
          {glyph('h-5 w-5 shrink-0 text-brand')}
          <span className="truncate">Search tools, parts or brands…</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search products"
          className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-surface-strong"
        >
          {glyph('h-[21px] w-[21px]')}
        </button>
      )}

      {/* TOP-anchored like the sign-in sheet: the input pins near the top and the keyboard overlays the
          empty space below, so nothing tracks the keyboard (jump-proof) AND the autocomplete dropdown —
          which renders directly under the input — lands in the VISIBLE area above the keyboard instead of
          behind it (the bottom-sheet bug where typed results were unreachable). `!overflow-visible` lets
          the absolute dropdown float past the short input card; the dropdown caps its own height + scrolls. */}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        variant="sheet"
        anchor="top"
        ariaLabel="Search products"
        panelClassName="!overflow-visible"
      >
        <div className="p-4">
          <SearchAutocomplete autoFocus />
        </div>
      </Sheet>
    </>
  );
}
