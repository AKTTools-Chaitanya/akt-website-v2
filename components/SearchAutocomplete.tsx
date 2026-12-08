'use client';

import { useState, useRef, useEffect, useCallback, type FormEvent, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { track } from '@/lib/gtm';

interface Suggestion {
  label: string;
  image?: string;
  href: string;
}

/**
 * Pinned search with autocomplete — enhances, never replaces, the plain form: with JS off it still
 * submits `q` to /search (progressive enhancement, good for crawlers). With JS it debounces a call
 * to the thin `/api/search/suggest` BFF (shared `api-app-search` term index) and shows a dropdown.
 * A failed/empty suggest yields no dropdown — the field still searches. Keyboard: ↑/↓/Enter/Esc.
 */
export function SearchAutocomplete({
  initialQuery = '',
  autoFocus = false,
  layout = 'dropdown',
  onClose,
}: {
  initialQuery?: string;
  autoFocus?: boolean;
  /** `dropdown` (default): a floating results card under the input (desktop header). `panel`: the input
   *  and results share ONE full-screen surface (the mobile search sheet) — a back button, then in-flow
   *  rows, like the New App. No detached second box. */
  layout?: 'dropdown' | 'panel';
  /** `panel` only — called by the back button to close the search sheet. */
  onClose?: () => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setItems([]);
      setOpen(false);
      return;
    }
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((d: { suggestions?: Suggestion[] }) => {
          setItems(Array.isArray(d.suggestions) ? d.suggestions : []);
          setActive(-1);
          setOpen(true);
        })
        .catch(() => {
          /* aborted or network error — leave the field working as a plain search */
        });
    }, 180);
    return () => clearTimeout(timerRef.current);
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && items[active]) return go(items[active].href);
    const term = q.trim();
    if (term) {
      track.search(term); // GA4 search — once per real submission (term only, no PII)
      go(`/search?q=${encodeURIComponent(term)}`);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open || items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const runTerm = (term: string) => {
    const t = term.trim();
    if (!t) return;
    track.search(t);
    go(`/search?q=${encodeURIComponent(t)}`);
  };

  // PANEL layout — one full-screen surface (the mobile search sheet): a back button + field header, then
  // the results in-flow directly below, like the New App. No floating second card, no gap.
  if (layout === 'panel') {
    const term = q.trim();
    return (
      <div ref={boxRef} className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5 border-b border-surface-border px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="grid h-10 w-10 flex-none place-items-center rounded-full text-ink transition hover:bg-surface-strong active:bg-surface-strong"
          >
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <form action="/search" onSubmit={onSubmit} role="search" className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 rounded-full bg-surface-alt px-4 py-2.5">
              <svg className="pointer-events-none h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                name="q"
                type="search"
                autoComplete="off"
                autoFocus={autoFocus}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={() => items.length > 0 && setOpen(true)}
                placeholder="Search tools, parts or brands…"
                aria-label="Search products"
                role="combobox"
                aria-expanded={open}
                aria-autocomplete="list"
                aria-controls="search-suggestions"
                className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-soft [&::-webkit-search-cancel-button]:appearance-none"
              />
              {q.length > 0 && (
                <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="grid h-6 w-6 flex-none place-items-center rounded-full text-ink-soft transition hover:bg-surface-strong">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {open && items.length > 0 && (
            <ul id="search-suggestions" role="listbox">
              {items.map((s, i) => (
                <li key={`${s.label}-${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(s.href)}
                    className={'flex w-full items-center gap-3 border-b border-surface-border px-4 py-3 text-left text-sm transition ' + (i === active ? 'bg-surface-alt' : 'active:bg-surface-alt')}
                  >
                    {s.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.image} alt="" width={32} height={32} loading="lazy" decoding="async" className="h-8 w-8 shrink-0 rounded object-contain" />
                    ) : (
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded bg-surface-strong text-ink-soft">
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
                      </span>
                    )}
                    <span className="flex-1 truncate text-ink">{s.label}</span>
                    <svg className="h-4 w-4 shrink-0 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 17 17 7M9 7h8v8" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {term.length >= 2 && (
            <button
              type="button"
              onClick={() => runTerm(term)}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm text-ink transition active:bg-surface-alt"
            >
              <svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              <span className="truncate">Search for “<span className="font-semibold">{term}</span>”</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative">
      <form action="/search" onSubmit={onSubmit} role="search">
        <div className="flex items-center gap-2.5 rounded-2xl bg-surface-alt px-4 py-3">
          <svg className="pointer-events-none h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            name="q"
            type="search"
            autoComplete="off"
            autoFocus={autoFocus}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => items.length > 0 && setOpen(true)}
            placeholder="Search tools, parts or brands…"
            aria-label="Search products"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls="search-suggestions"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-soft"
          />
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-ink-soft" aria-hidden>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </span>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-ink-soft" aria-hidden>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 4h-5L8 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-4l-1.5-2Z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </span>
        </div>
      </form>

      {open && items.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[24rem] overflow-y-auto overscroll-contain rounded-2xl border border-surface-border bg-white py-1 shadow-pinned">
          {items.map((s, i) => (
            <li key={`${s.label}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(s.href)}
                className={'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition ' + (i === active ? 'bg-surface-alt' : 'hover:bg-surface-alt')}
              >
                {/* Ephemeral 28px dropdown thumbs: a plain tag avoids a /_next/image round-trip per keystroke. */}
                {s.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image} alt="" width={28} height={28} loading="lazy" decoding="async" className="h-7 w-7 shrink-0 rounded object-contain" />
                ) : (
                  <span className="h-7 w-7 shrink-0 rounded bg-surface-strong" />
                )}
                <span className="flex-1 truncate text-ink">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
