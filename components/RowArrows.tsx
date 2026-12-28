'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Previous/next arrows for a sliding row. Touch users swipe; the scrollbar is hidden, so mouse users
 *  need them. `content` names what is in the row: a change measures the row again. */
export function useSlidingRow(content: unknown) {
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const measure = useCallback(() => {
    const el = row.current;
    if (el) setEdge({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, content]);
  const move = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: 'smooth' });
  return { row, edge, measure, move };
}

/** Shown to mouse users only, and only while there is more to scroll. */
export function RowArrows({ of, edge, move }: { of: string } & Pick<ReturnType<typeof useSlidingRow>, 'edge' | 'move'>) {
  if (edge.start && edge.end) return null;
  return (
    <div className="hidden gap-1.5 [@media(pointer:fine)]:flex">
      <Arrow label={`Previous ${of}`} path="m15 18-6-6 6-6" disabled={edge.start} onClick={() => move(-1)} />
      <Arrow label={`More ${of}`} path="m9 18 6-6-6-6" disabled={edge.end} onClick={() => move(1)} />
    </div>
  );
}

/** aria-disabled, not disabled: a disabled button would drop a keyboard user's place at the end of the row. */
function Arrow({ label, path, disabled, onClick }: { label: string; path: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-disabled={disabled} onClick={disabled ? undefined : onClick} className="flex h-8 w-8 items-center justify-center rounded-full border border-surface-border bg-surface text-ink transition hover:border-ink aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:border-surface-border">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={path} /></svg>
    </button>
  );
}
