'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { ProductPhoto } from '@/components/ProductPhoto';
import {
  MAX_SCALE,
  MIN_SCALE,
  WHEEL_STEP,
  clampPan,
  clampScale,
  focalPan,
  nextDoubleTapScale,
  wrapIndex,
} from '@/lib/imageZoom';

/**
 * Full-screen PDP image viewer with zoom — the web counterpart of the New App's
 * `ProductImageViewer` (the behavioural source of truth). Same zoom rules (`lib/imageZoom.ts` is a
 * port of the app's), adapted to desktop input: the hero/thumbnail opens it, the wheel or the +/−
 * control zooms (toward the cursor), a double-click toggles fit↔2.5×, a drag pans when zoomed, and
 * ◀/▶ (or the arrow keys) move across the product's photos, wrapping.
 *
 * It is built on the shared {@link Sheet} primitive (`anchor="top"`, `fullBleed`, black panel) so it
 * inherits — rather than re-implements — the site's accessible-dialog behaviour: a focus trap,
 * reference-counted body-scroll lock, Esc-to-close, portal-to-body, restore-focus-to-trigger and
 * unmount-on-close. The images are the ones the PDP already loaded (`view.gallery`); they are drawn
 * through next/image, so no new request shape and no new backend endpoint.
 */
export function ProductImageViewer({
  open,
  images,
  initialIndex = 0,
  name,
  onClose,
}: {
  open: boolean;
  images: string[];
  initialIndex?: number;
  name: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(MIN_SCALE);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const stageRef = useRef<HTMLDivElement>(null);
  /* Pan bookkeeping, none of which should survive a release. */
  const drag = useRef<{ active: boolean; startX: number; startY: number; panX: number; panY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  const count = images.length;
  const zoomed = scale > MIN_SCALE + 0.01;

  // Back button closes the viewer instead of leaving the PDP. When the viewer opens we push a history
  // entry (same URL); a Back gesture pops it and we treat that as "close". Closing by X / Esc / backdrop
  // runs the cleanup, which consumes our pushed entry so the forward stack stays clean and a later Back
  // behaves normally. onClose is read through a ref so a parent passing a fresh closure each render
  // can't retrigger this effect (which would spuriously push/pop history while the viewer is open).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ pdpImageViewer: true }, '');
    const onPop = () => onCloseRef.current();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Closed by something other than Back → our entry is still on top; pop it ourselves.
      if (window.history.state?.pdpImageViewer) window.history.back();
    };
  }, [open]);

  const reset = useCallback(() => {
    setScale(MIN_SCALE);
    setPan({ x: 0, y: 0 });
  }, []);

  /* Opening — or being handed a different photo — must not inherit the last photo's page or zoom. */
  useEffect(() => {
    if (open) {
      setIndex(initialIndex);
      reset();
    }
  }, [open, initialIndex, reset]);

  const stageSize = useCallback(() => {
    const r = stageRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0 };
  }, []);

  /* The pointer offset from the stage centre, in CSS px — the frame `focalPan` works in. */
  const pointFromCentre = useCallback((clientX: number, clientY: number) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  }, []);

  const zoomTo = useCallback(
    (next: number, at?: { x: number; y: number }) => {
      const ns = clampScale(next);
      const { w, h } = stageSize();
      if (ns <= MIN_SCALE + 0.01) {
        setScale(MIN_SCALE);
        setPan({ x: 0, y: 0 });
        return;
      }
      const focus = at ?? { x: 0, y: 0 };
      const moved = focalPan(pan, scale, ns, focus);
      setScale(ns);
      setPan(clampPan(moved.x, moved.y, ns, w, h));
    },
    [pan, scale, stageSize],
  );

  const go = useCallback(
    (delta: number) => {
      if (count <= 1) return;
      setIndex((i) => wrapIndex(i + delta, count));
      reset();
    },
    [count, reset],
  );

  // Wheel-to-zoom. Attached natively (not via onWheel) so `preventDefault` is honoured on the
  // non-passive listener — otherwise the browser treats the wheel as a scroll and warns.
  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
      zoomTo(scale * factor, pointFromCentre(e.clientX, e.clientY));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [open, scale, zoomTo, pointFromCentre]);

  // Arrow keys page across photos; +/−/0 drive the zoom. Esc and Tab are the Sheet's.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomTo(scale * WHEEL_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomTo(scale / WHEEL_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        reset();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, go, zoomTo, scale, reset]);

  const onDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const next = nextDoubleTapScale(scale);
      zoomTo(next, next === MIN_SCALE ? undefined : pointFromCentre(e.clientX, e.clientY));
    },
    [scale, zoomTo, pointFromCentre],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!zoomed) return;
      drag.current = { active: true, startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false };
      stageRef.current?.setPointerCapture?.(e.pointerId);
    },
    [zoomed, pan],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d.active) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      const { w, h } = stageSize();
      setPan(clampPan(d.panX + dx, d.panY + dy, scale, w, h));
    },
    [scale, stageSize],
  );

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    drag.current.active = false;
    stageRef.current?.releasePointerCapture?.(e.pointerId);
  }, []);

  // Clicking the dark area around the photo closes — unless the "click" was the tail of a pan.
  const onBackdropClick = useCallback(() => {
    if (drag.current.moved) {
      drag.current.moved = false;
      return;
    }
    onClose();
  }, [onClose]);

  if (!count) return null;

  const src = images[wrapIndex(index, count)] ?? '';
  const cursor = zoomed ? (drag.current.active ? 'grabbing' : 'grab') : 'zoom-in';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      anchor="top"
      fullBleed
      ariaLabel={`${name} image viewer`}
      panelClassName="!bg-black !overflow-hidden"
    >
      <div className="flex h-full w-full flex-col" data-testid="product-image-viewer" data-scale={scale.toFixed(2)}>
        <div
          ref={stageRef}
          className="relative flex-1 touch-none select-none overflow-hidden"
          onDoubleClick={onDoubleClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          data-testid="product-image-viewer-stage"
        >
          {/* Backdrop: clicking the margin around the photo closes. Sits behind the photo, so a
              click on the photo itself never reaches it. */}
          <button
            type="button"
            aria-label="Close image viewer"
            onClick={onBackdropClick}
            className="absolute inset-0 cursor-zoom-out"
            data-testid="product-image-viewer-backdrop"
          />

          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="pointer-events-auto relative h-full w-full"
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`, cursor }}
            >
              <ProductPhoto
                key={src}
                onDark
                src={src}
                alt={`${name} — photo ${wrapIndex(index, count) + 1} of ${count}`}
                fill
                sizes="100vw"
                priority
                draggable={false}
                className="object-contain"
                data-testid="product-image-viewer-image"
              />
            </div>
          </div>
        </div>

        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          data-testid="product-image-viewer-close"
        >
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>

        {/* Prev / Next — only when there is somewhere to go */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous image"
              className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              data-testid="product-image-viewer-prev"
            >
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next image"
              className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              data-testid="product-image-viewer-next"
            >
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </>
        )}

        {/* Bottom bar: zoom controls, and the counter when there is more than one photo */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex items-center justify-center gap-3">
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/10 p-1 text-white backdrop-blur">
            <button
              type="button"
              onClick={() => zoomTo(scale / WHEEL_STEP)}
              disabled={scale <= MIN_SCALE + 0.01}
              aria-label="Zoom out"
              className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/20 disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              data-testid="product-image-viewer-zoom-out"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg>
            </button>
            <button
              type="button"
              onClick={() => zoomTo(scale * WHEEL_STEP)}
              disabled={scale >= MAX_SCALE - 0.01}
              aria-label="Zoom in"
              className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/20 disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              data-testid="product-image-viewer-zoom-in"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>

          {count > 1 && (
            <div
              className="pointer-events-none rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium text-white backdrop-blur"
              data-testid="product-image-viewer-counter"
            >
              {wrapIndex(index, count) + 1} / {count}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
