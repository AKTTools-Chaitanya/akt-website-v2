/**
 * The arithmetic behind the PDP zoom viewer, kept out of the component on purpose.
 *
 * This is a faithful port of the New App's `src/features/catalog/components/imageZoom.ts` — the
 * behavioural source of truth for the viewer — so the web viewer zooms and pans by exactly the same
 * rules the app does. A pinch (or a wheel, on the web) is three numbers — a scale and a translate on
 * each axis — and every bug in a zoom viewer is one of them going somewhere it should not: scale
 * running away, or the photo panning off-screen and leaving the customer dragging an empty black
 * field with no way back. None of that is observable through a gesture in jsdom, where there is no
 * layout and no real pointer, so here it is just functions over numbers and it is tested directly.
 */

/** Fit-to-screen. The photo always opens here and a double-click/press always returns here. */
export const MIN_SCALE = 1;
/** Past about 4x a 1080px variant is showing its own pixels, so there is nothing further to see. */
export const MAX_SCALE = 4;
/** Where one double-click (or a wheel step from fit) lands: close enough to read a part number. */
export const DOUBLE_TAP_SCALE = 2.5;
/** One wheel notch's multiplicative step. */
export const WHEEL_STEP = 1.2;

/** `-0` is equal to `0` but not identical to it; collapse it so it cannot leak into a transform. */
const z = (n: number): number => (n === 0 ? 0 : n);

export function clampScale(scale: number, min = MIN_SCALE, max = MAX_SCALE): number {
  /* A gesture that ends mid-flight can hand us NaN or Infinity. Both mean "this is not measurable",
     and the safe answer is fit — never max, which would jump the customer to full zoom. */
  if (!Number.isFinite(scale)) return min;
  return Math.min(max, Math.max(min, scale));
}

/** Double-click / double-tap toggles: anywhere above fit returns to fit, fit goes in. */
export function nextDoubleTapScale(current: number): number {
  return current > MIN_SCALE + 0.01 ? MIN_SCALE : DOUBLE_TAP_SCALE;
}

/**
 * How far the photo may be dragged at a given scale.
 *
 * At fit the answer is zero on both axes — there is no overflow to reveal, so a drag must not move
 * the photo at all. Above fit the overflow is the scaled size minus the view, and the photo may
 * travel half of that in each direction before its edge reaches the view's edge.
 */
export function panBounds(scale: number, viewWidth: number, viewHeight: number): { maxX: number; maxY: number } {
  const s = clampScale(scale);
  return {
    maxX: Math.max(0, (viewWidth * s - viewWidth) / 2),
    maxY: Math.max(0, (viewHeight * s - viewHeight) / 2),
  };
}

/** Keep a translate inside `panBounds`, so the photo's edge can never pass the view's edge. */
export function clampPan(
  x: number,
  y: number,
  scale: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  const { maxX, maxY } = panBounds(scale, viewWidth, viewHeight);
  const fx = Number.isFinite(x) ? x : 0;
  const fy = Number.isFinite(y) ? y : 0;
  return {
    x: z(Math.min(maxX, Math.max(-maxX, fx))),
    y: z(Math.min(maxY, Math.max(-maxY, fy))),
  };
}

/**
 * Whether a horizontal drag means "next photo" rather than "pan the photo".
 *
 * Zoomed in, a horizontal drag pans; at fit it pages. Letting both read the same drag is how a zoom
 * viewer ends up changing image while the customer is trying to look at the one they opened.
 */
export function pagingEnabledAt(scale: number): boolean {
  return scale <= MIN_SCALE + 0.01;
}

/**
 * The new pan that keeps the point under the pointer fixed as the scale changes (wheel-to-zoom
 * toward the cursor). `point` is measured from the stage centre, in CSS pixels; the result is
 * unclamped — the caller runs it through `clampPan`.
 */
export function focalPan(
  pan: { x: number; y: number },
  prevScale: number,
  nextScale: number,
  point: { x: number; y: number },
): { x: number; y: number } {
  const ps = clampScale(prevScale);
  /* The content coordinate currently under the pointer, then where that coordinate lands at the new
     scale — the difference is how far the translate must move to hold it in place. */
  const cx = (point.x - pan.x) / ps;
  const cy = (point.y - pan.y) / ps;
  return { x: z(point.x - cx * clampScale(nextScale)), y: z(point.y - cy * clampScale(nextScale)) };
}

/** Wrap an index into `[0, len)` — the web viewer's next/prev wraps, unlike the app's paged list. */
export function wrapIndex(index: number, len: number): number {
  if (len <= 0) return 0;
  return ((index % len) + len) % len;
}

/** The state a page resets to when it is closed or paged away from. */
export const RESET = { scale: MIN_SCALE, x: 0, y: 0 } as const;
