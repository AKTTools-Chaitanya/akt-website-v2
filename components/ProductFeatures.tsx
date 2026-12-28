'use client';

import { useState } from 'react';
import { LeadBold } from '@/components/ProductContent';

const PHONE = 6;
const DESKTOP = 8;

/** Features in two columns. The rest are folded, but always in the page's HTML. */
export function ProductFeatures({ items }: { items: string[] }) {
  const [all, setAll] = useState(false);
  const fold = (i: number) => (all || i < PHONE ? '' : i < DESKTOP ? 'max-lg:hidden' : 'hidden');
  return (
    <div>
      <ul className="grid gap-x-10 gap-y-2.5 lg:grid-cols-2">
        {items.map((f, i) => (
          <li key={`${f}-${i}`} className={`flex min-w-0 gap-2.5 text-[15px] leading-[22px] text-ink ${fold(i)}`}>
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
            <span className="min-w-0 break-words"><LeadBold text={f} /></span>
          </li>
        ))}
      </ul>
      {items.length > PHONE && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`mt-1 min-h-[44px] text-[15px] font-bold text-brand-700 ${items.length > DESKTOP ? '' : 'lg:hidden'}`}>
          {all ? 'Show less' : 'Show all features'}
        </button>
      )}
    </div>
  );
}
