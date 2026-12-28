'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isBuyingPage } from '@/lib/chrome';
import { NEW_YEAR_END, NEW_YEAR_MESSAGES, NEW_YEAR_START } from '@/lib/new-year';
import { prefersLessMotion, setMovingText, useMovingText } from '@/lib/moving-text';

const NOTICE = NEW_YEAR_MESSAGES.map((m) => m.join('. ')).join('. ') + '.';

/** The New Year holiday notice under the header. Not on the cart and checkout pages.
 *  PAGE_MARKS hides it before its first day; it is gone after the holiday. */
export function NewYearStrip() {
  const pathname = usePathname();
  const [over, setOver] = useState(false);

  // A page left open over midnight, or a phone waking up later. (PAGE_MARKS covers a fresh load.)
  // On the first day an open page shows it when the customer comes back to the page, so nothing moves while they read.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const check = () => {
      const now = Date.now();
      const left = NEW_YEAR_END - now;
      document.documentElement.toggleAttribute('data-ny-off', now < NEW_YEAR_START || left <= 0);
      setOver(left <= 0);
      clearTimeout(t);
      // The clock can be a little behind the timer, so look again until the holiday is really over.
      if (left > 0) t = setTimeout(check, Math.min(Math.max(1000, left), 2 ** 31 - 1));
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);

  return over || isBuyingPage(pathname) ? null : <Strip />;
}

function Strip() {
  const { paused } = useMovingText();
  const [i, setI] = useState(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (prefersLessMotion()) setMovingText({ paused: true }); // still, until the customer presses play
  }, []);

  useEffect(() => {
    if (paused) return;
    let fade: ReturnType<typeof setTimeout>;
    const next = () => {
      setI((n) => (n + 1) % NEW_YEAR_MESSAGES.length);
      setHidden(false);
    };
    const t = setInterval(() => {
      if (document.hidden) return;
      if (prefersLessMotion()) return next();
      setHidden(true);
      fade = setTimeout(next, 260);
    }, 4500);
    return () => {
      clearInterval(t);
      clearTimeout(fade);
      setHidden(false);
    };
  }, [paused]);

  const [head, sub] = NEW_YEAR_MESSAGES[i]!;
  return (
    <section aria-label="New Year holiday" data-nosnippet="" className="new-year-strip container-x pt-2 sm:pb-1.5 sm:pt-3.5 print:hidden">
      <div className="flex h-16 items-center rounded-2xl border border-frost-border bg-frost pl-3 pr-1 sm:pl-5 sm:pr-3">
        <p className="sr-only">{NOTICE}</p>
        <div aria-hidden className="flex min-w-0 flex-1 items-center gap-3 max-[374px]:gap-2.5 sm:gap-4">
          <span className="w-[42px] flex-none max-[339px]:hidden overflow-hidden rounded-[10px] bg-surface text-center shadow-frost">
            <span className="block bg-brand text-[11px] font-bold leading-4 text-white">Jan</span>
            <span className="block text-[19px] font-black leading-[26px] text-ink">1</span>
          </span>
          <span className={`flex min-w-0 flex-col gap-0.5 transition duration-[260ms] ease-in-out sm:flex-row sm:items-baseline sm:gap-3 ${hidden ? 'translate-y-1.5 opacity-0' : ''}`}>
            <span className="truncate text-[15px] font-bold leading-5 text-ink max-[374px]:text-[13.5px] sm:text-[17px]">{head}</span>
            <span className="truncate text-[13px] leading-[17px] text-frost-ink max-[374px]:text-[12.5px] sm:text-[15px]">{sub}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMovingText({ paused: !paused })}
          aria-label={paused ? 'Play moving text' : 'Pause moving text'}
          className="grid h-11 w-11 flex-none place-items-center rounded-full text-frost-ink"
        >
          <svg className="h-[13px] w-[13px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            {paused ? <path d="M6 4l14 8-14 8z" /> : <path d="M6 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />}
          </svg>
        </button>
      </div>
    </section>
  );
}
