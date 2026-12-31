'use client';

import { Suspense, useState, useRef, useEffect, useCallback, type FormEvent, type KeyboardEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { track } from '@/lib/gtm';
import { getRecentSearches, pushRecentSearch, removeRecentSearch, clearRecentSearches } from '@/lib/recent-searches';
import { MovingSearchText, SEARCH_HINT } from './MovingSearchText';
import { POPULAR_SEARCHES } from '@/lib/popular-searches';

interface Suggestion {
  label: string;
  image?: string;
  href: string;
}

/** Tells the box which words the results page is showing. Alone in a Suspense, so saved pages stay saved. */
function SearchedWords({ onWords }: { onWords: (words: string) => void }) {
  const onResults = usePathname() === '/search';
  const words = useSearchParams().get('q') ?? '';
  useEffect(() => {
    if (onResults) onWords(words);
  }, [onResults, words, onWords]);
  return null;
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
  // Per-device recent-search history (panel empty state). Loaded on mount and refreshed whenever the
  // field regains focus, so a term searched since (the sheet closes on navigation) shows on re-open.
  const [recents, setRecents] = useState<string[]>([]);
  const refreshRecents = useCallback(() => setRecents(getRecentSearches()), []);
  useEffect(() => { refreshRecents(); }, [refreshRecents]);
  // The empty, untouched box shows the moving text instead of the placeholder (false until we can see the box).
  const [idle, setIdle] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const moving = idle && !q;
  const boxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Only typing asks for suggestions: words put back after a search must not open the list over the results.
  const typed = useRef(false);
  const type = (words: string) => { typed.current = true; setQ(words); };
  const stopSuggest = useCallback(() => {
    typed.current = false;
    clearTimeout(timerRef.current);
    abortRef.current?.abort();
  }, []);
  // The search this box has just asked for, until its results open.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    const el = inputRef.current;
    setIdle(!!el && document.activeElement !== el && !el.value);
    if (el?.value) { // typed before the page was ready
      type(el.value);
      asked.current = new URLSearchParams(window.location.search).get('q');
    }
    const onBackOrForward = () => { asked.current = null; };
    window.addEventListener('popstate', onBackOrForward);
    return () => window.removeEventListener('popstate', onBackOrForward);
  }, []);
  const showWords = useCallback((words: string) => {
    stopSuggest();
    setQ(words);
    setItems([]);
    setOpen(false);
  }, [stopSuggest]);
  // Results have opened. Words typed while they were loading stay; Back, Forward and links show that search's words.
  const onResults = useCallback((words: string) => {
    const keep = typed.current && asked.current === words;
    asked.current = null;
    if (!keep) showWords(words);
  }, [showWords]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setItems([]);
      setOpen(false);
      return;
    }
    if (!typed.current) return;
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
    (href: string, words: string) => {
      showWords(words);
      asked.current = words;
      router.push(href);
      onClose?.(); // also when the results page was already open behind the sheet
    },
    [router, showWords, onClose],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && items[active]) return go(items[active].href, items[active].label);
    const term = q.trim();
    if (term) {
      track.search(term); // GA4 search — once per real submission (term only, no PII)
      pushRecentSearch(term); // remember the typed query for the "Recent" chips (local only)
      go(`/search?q=${encodeURIComponent(term)}`, term);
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
    pushRecentSearch(t); // chip tap / "Search for X" also promotes the term in history
    go(`/search?q=${encodeURIComponent(t)}`, t);
  };

  const onRemoveRecent = (term: string) => setRecents(removeRecentSearch(term));
  const onClearRecents = () => { clearRecentSearches(); setRecents([]); };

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
                onChange={(e) => type(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={() => { refreshRecents(); if (items.length > 0) setOpen(true); }}
                placeholder={SEARCH_HINT}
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
          {/* Empty state (New-App parity): the search screen is not blank — recent history (per-device)
              then popular seeds, so there is always something to tap. Shown until a real term is typed. */}
          {term.length < 2 && (
            <div className="px-4 py-5">
              {recents.length > 0 && (
                <section className="mb-7">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Recent</span>
                    <button type="button" onClick={onClearRecents} className="text-[13px] font-bold text-brand transition active:opacity-70">
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recents.map((t) => (
                      <span key={t} className="inline-flex items-center rounded-full border border-surface-border bg-surface-alt py-1.5 pl-3 pr-1.5 text-[13px] text-ink-soft">
                        <button type="button" onClick={() => runTerm(t)} className="inline-flex items-center gap-1.5">
                          <svg className="h-3.5 w-3.5 shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                          <span className="max-w-[60vw] truncate">{t}</span>
                        </button>
                        <button type="button" onClick={() => onRemoveRecent(t)} aria-label={`Remove ${t} from recent searches`} className="ml-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-surface-strong hover:text-ink">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              )}
              <section>
                <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Popular right now</div>
                <div className="flex flex-wrap gap-2">
                  {POPULAR_SEARCHES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => runTerm(t)}
                      className="inline-flex items-center gap-2 rounded-full border border-surface-border bg-surface px-3.5 py-2 text-[13px] font-medium text-ink-soft transition hover:border-brand hover:text-brand active:border-brand"
                    >
                      <svg className="h-3.5 w-3.5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 17l6-6 4 4 7-7" /><path d="M14 8h6v6" /></svg>
                      {t}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
          {open && items.length > 0 && (
            <ul id="search-suggestions" role="listbox">
              {items.map((s, i) => (
                <li key={`${s.label}-${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(s.href, s.label)}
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
      <Suspense fallback={null}><SearchedWords onWords={onResults} /></Suspense>
      <form action="/search" onSubmit={onSubmit} role="search">
        <div className="flex items-center gap-2.5 rounded-2xl bg-surface-alt px-4 py-3">
          <svg className="pointer-events-none h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
              name="q"
              type="search"
              autoComplete="off"
              autoFocus={autoFocus}
              value={q}
              onChange={(e) => type(e.target.value)}
              onKeyDown={onKeyDown}
              onFocus={() => { setIdle(false); if (items.length > 0) setOpen(true); }}
              onBlur={() => setIdle(true)}
              placeholder={SEARCH_HINT}
              aria-label="Search products"
              role="combobox"
              aria-expanded={open}
              aria-autocomplete="list"
              aria-controls="search-suggestions"
              className={`block w-full bg-transparent text-[15px] text-ink outline-none ${moving ? 'placeholder:text-transparent' : 'placeholder:text-ink-soft'} [&::-webkit-search-cancel-button]:appearance-none`}
            />
            {moving && <span className="pointer-events-none absolute inset-0 flex items-center text-[15px] text-ink-soft"><MovingSearchText /></span>}
          </div>
          {q.length > 0 && (
            <button type="button" onClick={() => { showWords(''); inputRef.current?.focus(); }} aria-label="Clear search" className="-my-2 -mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft transition hover:text-ink">
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
      </form>

      {open && items.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[24rem] overflow-y-auto overscroll-contain rounded-2xl border border-surface-border bg-white py-1 shadow-pinned">
          {items.map((s, i) => (
            <li key={`${s.label}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(s.href, s.label)}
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
