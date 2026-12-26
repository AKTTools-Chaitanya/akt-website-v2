'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Sheet } from '@/components/ui/Sheet';
import type { SubNav } from '@/lib/catalog';

/**
 * "See all N" under the phone/tablet subcategory rail: the SAME links as the rail, laid out three
 * across in the shared Sheet, so a long rail does not have to be scrolled to find one subcategory.
 */
export function SubcategorySheet({ subNav }: { subNav: SubNav }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [subNav.activeSlug, subNav.allHref]);
  if (subNav.items.length < 6) return null;

  const items = [{ slug: '', name: `All ${subNav.categoryName}`, href: subNav.allHref, image: '' }, ...subNav.items];
  return (
    <div className="ui-seeall lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 15 6-6 6 6" /></svg>
        See all {subNav.items.length}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} variant="sheet" labelledBy="subcategories-title">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-surface-border bg-surface px-5 py-3">
          <h2 id="subcategories-title" className="text-lg font-bold text-ink">{subNav.items.length} subcategories</h2>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-soft">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        <ul className="grid grid-cols-3 gap-x-3 gap-y-5 bg-[#F5F8FB] px-4 pb-8 pt-5">
          {items.map((s) => {
            const on = s.slug === (subNav.activeSlug ?? '');
            return (
              <li key={s.slug || 'all'}>
                <Link href={s.href} onClick={() => setOpen(false)} aria-current={on ? 'page' : undefined} className={`flex flex-col items-center gap-2 text-center text-xs leading-[15px] ${on ? 'font-bold text-brand-700' : 'text-ink'}`}>
                  <span className={`flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-[0_10px_18px_-12px_rgba(44,74,110,.45)] ${on ? 'ring-1 ring-brand' : ''}`}>
                    {s.image ? (
                      <Image src={s.image} alt="" width={96} height={96} className="h-full w-full object-contain" />
                    ) : (
                      <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
                    )}
                  </span>
                  {s.name}
                </Link>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </div>
  );
}
