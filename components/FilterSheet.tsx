'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet } from '@/components/ui/Sheet';
import { catalogHref, type CatalogParams } from '@/lib/query';

/**
 * Mobile/tablet filter control — a "Filters" button that opens the shared Sheet. It carries the SAME
 * three dimensions as the desktop sidebar (in-stock, brand, category) and, like the New App's
 * FilterPanel, is DRAFT-then-Apply: toggles build a pending selection and "Apply" navigates once to the
 * identical `catalogHref` the desktop links would produce — same URLs, same results, no divergence.
 * Shown only below lg (the desktop sidebar covers ≥lg).
 */
type Draft = { brands: string[]; categories: string[]; instock: boolean };

export function FilterSheet({
  basePath,
  params,
  brandEntries,
  catEntries,
  showBrandFacet,
  showCategoryFacet,
}: {
  basePath: string;
  params: CatalogParams;
  brandEntries: [string, number][];
  catEntries: [string, number][];
  showBrandFacet: boolean;
  showCategoryFacet: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ brands: params.brands, categories: params.categories, instock: params.instock });

  // Re-seed the draft from the live URL params each time the sheet opens (and if nav changed them).
  useEffect(() => {
    if (open) setDraft({ brands: params.brands, categories: params.categories, instock: params.instock });
  }, [open, params.brands, params.categories, params.instock]);

  const activeCount = params.brands.length + params.categories.length + (params.instock ? 1 : 0);
  const draftCount = draft.brands.length + draft.categories.length + (draft.instock ? 1 : 0);

  const toggle = (key: 'brands' | 'categories', val: string) =>
    setDraft((d) => ({ ...d, [key]: d[key].includes(val) ? d[key].filter((x) => x !== val) : [...d[key], val] }));

  const apply = () => {
    router.push(catalogHref(basePath, params, { brands: draft.brands, categories: draft.categories, instock: draft.instock, page: 1 }));
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${
          activeCount > 0 ? 'border-brand bg-brand/10 text-brand-700' : 'border-surface-border bg-surface text-ink hover:border-ink'
        }`}
      >
        <svg className="h-[15px] w-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {/* "N filters" / "Filters" — the New App's SearchChip label; the count lives in the words,
            so there is no separate badge to echo it. */}
        {activeCount > 0 ? `${activeCount} filter${activeCount === 1 ? '' : 's'}` : 'Filters'}
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} variant="sheet" labelledBy="filter-title">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-surface-border bg-surface px-5 py-4">
          <h2 id="filter-title" className="text-base font-semibold text-ink">Filters</h2>
          <button onClick={() => setOpen(false)} aria-label="Close" className="rounded p-1 text-ink-muted hover:text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="px-5 py-4">
          <label className="flex cursor-pointer items-center gap-2.5 py-1.5 text-sm text-ink">
            <input type="checkbox" checked={draft.instock} onChange={() => setDraft((d) => ({ ...d, instock: !d.instock }))} className="h-4 w-4 accent-brand" />
            In stock
          </label>

          {showBrandFacet && brandEntries.length > 0 && (
            <Section title="Brand" entries={brandEntries} selected={draft.brands} onToggle={(v) => toggle('brands', v)} />
          )}
          {showCategoryFacet && catEntries.length > 0 && (
            <Section title="Category" entries={catEntries} selected={draft.categories} onToggle={(v) => toggle('categories', v)} />
          )}
        </div>

        <footer className="sticky bottom-0 flex gap-2 border-t border-surface-border bg-surface px-5 py-3">
          <button type="button" onClick={() => setDraft({ brands: [], categories: [], instock: false })} className="flex-1 rounded-lg border border-surface-border py-2.5 text-sm font-semibold text-ink active:border-brand">
            Clear
          </button>
          <button type="button" onClick={apply} className="flex-1 rounded-lg bg-brand py-2.5 text-sm font-semibold text-white active:scale-[0.98]">
            Apply{draftCount > 0 ? ` (${draftCount})` : ''}
          </button>
        </footer>
      </Sheet>
    </>
  );
}

function Section({
  title,
  entries,
  selected,
  onToggle,
}: {
  title: string;
  entries: [string, number][];
  selected: string[];
  onToggle: (v: string) => void;
}) {
  return (
    <div className="mt-5">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="mt-2 space-y-0.5">
        {entries.map(([name, count]) => (
          <li key={name}>
            <label className="flex cursor-pointer items-center gap-2.5 py-1.5 text-sm text-ink-soft">
              <input type="checkbox" checked={selected.includes(name)} onChange={() => onToggle(name)} className="h-4 w-4 accent-brand" />
              <span className="flex-1 truncate">{name}</span>
              <span className="text-xs text-ink-muted">{count}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
