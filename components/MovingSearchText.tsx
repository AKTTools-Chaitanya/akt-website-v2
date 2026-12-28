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
  g.font = `400 15px ${getComputedStyle(box).fontFamily}`;
  let s = name;
  while (s.includes(' ') && g.measureText(`Search for ${s}`).width > box.clientWidth - 2) s = s.slice(0, s.lastIndexOf(' '));
  return s;
}

const FADE = 220;
const SHOW = 3000;

/**
 * The words shown in an EMPTY search box: the normal hint, then "Search for" and the Hot Selling names in turn.
 * All in the plain grey of the hint, so it never looks like something already typed. Only a picture of text:
 * it is never the box's value, and screen readers skip it (the box has its own label).
 */
export function MovingSearchText() {
  const { names, paused } = useMovingText();
  const pathname = usePathname();
  const box = useRef<HTMLSpanElement>(null);
  const [name, setName] = useState<string | null>(null); // null = the normal hint
  const [out, setOut] = useState(false); // fading out
  const at = useRef(-1);
  // Not beside a customer's own results, and not while buying.
  const on = names.length > 0 && pathname !== '/search' && !isBuyingPage(pathname);

  useEffect(() => {
    at.current = -1;
    setName(null);
  }, [names, on]);

  useEffect(() => {
    if (!on || paused) return;
    let fade: ReturnType<typeof setTimeout>;
    const t = setInterval(() => {
      if (document.hidden || !box.current?.clientWidth) return; // hidden tab, or the box of the other screen size
      if (prefersLessMotion()) return setName(null);
      setOut(true);
      fade = setTimeout(() => {
        setOut(false);
        if (!box.current) return;
        at.current = (at.current + 1) % names.length;
        setName(fit(names[at.current]!, box.current));
      }, FADE);
    }, FADE + FADE + SHOW); // out, in, and 3 seconds to read
    return () => {
      clearInterval(t);
      clearTimeout(fade);
      setOut(false);
    };
  }, [names, on, paused]);

  const move = out ? 'transition duration-[220ms] ease-in -translate-y-2 opacity-0' : '';
  return (
    <span ref={box} aria-hidden data-testid="moving-search" className="-my-2 block min-w-0 flex-1 truncate py-2">
      {name === null ? (
        <span className={`block truncate ${move}`}>{SEARCH_HINT}</span>
      ) : (
        <>Search for <span key={name} className={`inline-block ${out ? move : 'search-name-in'}`}>{name}</span></>
      )}
    </span>
  );
}
