'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isBuyingPage } from '@/lib/chrome';
import { prefersLessMotion, setMovingText, useMovingText } from '@/lib/moving-text';

export const SEARCH_HINT = 'Search tools, parts or brands…';

/** Rendered by the home page: hands its Hot Selling names to the search boxes. */
export function SearchNames({ names }: { names: string[] }) {
  const key = names.join('\n');
  useEffect(() => setMovingText({ names: key ? key.split('\n') : [] }), [key]);
  return null;
}

/** Drops words from the end until the name fits the box, so it never ends in half a word. */
function fit(name: string, box: HTMLElement): string {
  const g = document.createElement('canvas').getContext('2d');
  if (!g || !box.clientWidth) return name;
  g.font = `700 15px ${getComputedStyle(box).fontFamily}`;
  let s = name;
  while (s.includes(' ') && g.measureText(`Search ${s}`).width > box.clientWidth - 6) s = s.slice(0, s.lastIndexOf(' '));
  return s;
}

/**
 * The words shown in an EMPTY search box: the normal hint, then the Hot Selling names typed one by one, once.
 * Only a picture of text: it is never the box's value, and screen readers skip it (the box has its own label).
 */
export function MovingSearchText() {
  const { names, paused } = useMovingText();
  const pathname = usePathname();
  const box = useRef<HTMLSpanElement>(null);
  const [typed, setTyped] = useState<string | null>(null); // null = the normal hint
  const step = useRef({ at: -1, n: 0, hold: 20, back: true, name: '' });
  // Not beside a customer's own results, and not while buying.
  const on = names.length > 0 && pathname !== '/search' && !isBuyingPage(pathname);

  useEffect(() => {
    step.current = { at: -1, n: 0, hold: 20, back: true, name: '' };
    setTyped(null);
  }, [names, on]);

  useEffect(() => {
    if (!on || paused) return;
    const t = setInterval(() => {
      const el = box.current;
      if (document.hidden || !el?.clientWidth) return; // hidden tab, or the box of the other screen size
      const s = step.current;
      if (prefersLessMotion()) return setTyped(null);
      if (s.hold > 0) return void s.hold--;
      if (s.back && s.n > 0) s.n = Math.max(0, s.n - 2);
      else if (s.back) {
        // One round, then the normal hint: text that never stops needs a pause button, and that goes with the New Year strip.
        if (++s.at >= names.length) {
          clearInterval(t);
          return setTyped(null);
        }
        s.back = false;
        s.name = fit(names[s.at]!, el);
      } else if (s.n < s.name.length) s.n++;
      else {
        s.back = true;
        s.hold = 20;
      }
      setTyped(s.name.slice(0, s.n));
    }, 80);
    return () => clearInterval(t);
  }, [names, on, paused]);

  return (
    <span ref={box} aria-hidden data-testid="moving-search" className="block min-w-0 flex-1 truncate">
      {typed === null ? SEARCH_HINT : <>Search <span className="border-r-2 border-brand pr-px font-bold text-ink">{typed}</span></>}
    </span>
  );
}
