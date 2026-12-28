'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { uiCards } from '@/lib/theme';
import { NoPhoto, ProductPhoto } from '@/components/ProductPhoto';
import { ProductImageViewer } from '@/components/ProductImageViewer';

const FRAME = 'relative aspect-square w-full overflow-hidden rounded-2xl border border-surface-border bg-surface';
const smooth = (): ScrollBehavior => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/**
 * Product photos. The photo changes in place: swipe on a phone (the browser's own sideways scroll, so the page
 * still scrolls up and down), arrows and the arrow keys on a computer, small photos on both. Only a click on
 * the big photo opens the full-screen {@link ProductImageViewer}.
 *
 * The first photo is the LCP element and gets `priority`. The second follows it, ready for a swipe; the rest are
 * drawn only when the customer gets near them, so they are not all downloaded with the page. Every frame is square: no jump.
 */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const count = images.length;
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(1); // photos 0..ready-1 are drawn (and the one next to the current)
  /** Which photo the full-screen viewer opens on, or null when it is closed. */
  const [openAt, setOpenAt] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const goingTo = useRef<number | null>(null); // while a button or key moves the photos, ignore the ones passing by

  const near = useCallback((i: number) => setReady((r) => Math.max(r, Math.min(count, i + 2))), [count]);

  const go = useCallback((to: number) => {
    const el = track.current;
    const i = Math.min(count - 1, Math.max(0, to));
    if (!el || i === active) return;
    near(i);
    setActive(i);
    goingTo.current = i;
    el.scrollTo({ left: i * el.clientWidth, behavior: smooth() });
  }, [active, count, near]);

  const onScroll = () => {
    const el = track.current;
    if (!el?.clientWidth) return;
    const at = el.scrollLeft / el.clientWidth;
    const i = Math.min(count - 1, Math.max(0, Math.round(at)));
    if (goingTo.current !== null) {
      if (Math.abs(at - goingTo.current) < 0.02) goingTo.current = null;
      return;
    }
    if (i !== active) { near(i); setActive(i); }
  };

  // Left and right arrow keys, but not while typing, not in another dialog, and not Alt+Left (Back).
  useEffect(() => {
    if (count < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="tablist"], [role="radiogroup"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      go(active + (e.key === 'ArrowRight' ? 1 : -1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, count, go]);

  // Keyboard focus stays on the photo that is shown, so Enter opens that one.
  useEffect(() => {
    const el = track.current;
    const now = document.activeElement;
    if (el && now && now !== el && el.contains(now)) (el.children[active] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [active]);

  // Keep the chosen small photo in view, moving only the strip and never the page.
  useEffect(() => {
    const box = thumbs.current;
    const el = box?.children[active] as HTMLElement | undefined;
    if (!box || !el || !box.scrollTo) return;
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, top: el.offsetTop - (box.clientHeight - el.offsetHeight) / 2, behavior: smooth() });
  }, [active]);

  if (!count) return <div className={FRAME}><NoPhoto /></div>;

  return (
    <div className="flex flex-col gap-2.5 lg:flex-row-reverse lg:gap-2 xl:gap-3">
      <div className={`${FRAME} min-w-0 lg:flex-1`} onPointerEnter={() => near(active)} onTouchStart={() => { goingTo.current = null; near(active); }}>
        <div ref={track} onScroll={onScroll} className="scrollbar-hide flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain" data-testid="product-gallery-track">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setOpenAt(i)}
              onFocus={() => near(i)}
              tabIndex={i === active ? 0 : -1}
              aria-hidden={i !== active}
              aria-label={`Open photo ${i + 1} of ${count} full screen, ${name}`}
              className="relative h-full w-full flex-none cursor-zoom-in snap-center snap-always focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              data-testid={i === active ? 'product-gallery-open' : undefined}
            >
              {(i < ready || i === active) && (
                <ProductPhoto
                  src={src}
                  alt={`${name} — image ${i + 1} of ${count}`}
                  fill
                  sizes="(max-width: 1023px) 100vw, 480px"
                  {...(i === 0 ? { priority: true, onLoad: () => near(0) } : { loading: 'eager' as const })}
                  draggable={false}
                  className="object-contain p-4"
                />
              )}
            </button>
          ))}
        </div>

        {count > 1 && (
          <>
            <Arrow label="Previous photo" side="left-3" d="m15 5-7 7 7 7" disabled={active === 0} onClick={() => go(active - 1)} />
            <Arrow label="Next photo" side="right-3" d="m9 5 7 7-7 7" disabled={active === count - 1} onClick={() => go(active + 1)} />
            <span className="pointer-events-none absolute bottom-3 right-3 rounded-xl bg-white px-2.5 py-1 text-[13px] font-bold text-ink shadow-card" data-testid="product-gallery-count">
              {active + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="lg:relative lg:w-12 lg:flex-none xl:w-16">
          <div ref={thumbs} className="scrollbar-hide relative flex gap-2 overflow-x-auto lg:absolute lg:inset-0 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
            {images.map((src, i) => (
              <button
                key={`${src}-${i}`}
                type="button"
                onClick={() => go(i)}
                aria-label={`Show photo ${i + 1} of ${count}`}
                aria-current={i === active || undefined}
                className={
                  'relative h-[60px] w-[60px] flex-none overflow-hidden rounded-[10px] border-2 bg-surface transition focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink lg:h-12 lg:w-12 xl:h-16 xl:w-16 ' +
                  (i === active ? 'border-brand' : 'border-surface-border hover:border-ink-muted')
                }
                data-testid={`product-gallery-thumb-${i}`}
              >
                <ProductPhoto small src={src} alt={uiCards ? `${name}, photo ${i + 1}` : ''} fill sizes="64px" loading="lazy" className="object-contain p-1" />
              </button>
            ))}
          </div>
        </div>
      )}

      <ProductImageViewer open={openAt !== null} images={images} initialIndex={openAt ?? 0} name={name} onClose={() => setOpenAt(null)} />
    </div>
  );
}

/** Computers only; phones swipe. */
function Arrow({ label, side, d, disabled, onClick }: { label: string; side: string; d: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={disabled}
      aria-label={label}
      className={`absolute ${side} top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-ink shadow-hover transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand lg:grid ${disabled ? 'cursor-default opacity-35' : 'hover:bg-surface-alt'}`}
    >
      <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
    </button>
  );
}
