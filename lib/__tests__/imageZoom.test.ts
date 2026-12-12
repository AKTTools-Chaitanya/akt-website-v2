import { describe, expect, it } from 'vitest';
import {
  DOUBLE_TAP_SCALE,
  MAX_SCALE,
  MIN_SCALE,
  clampPan,
  clampScale,
  focalPan,
  nextDoubleTapScale,
  pagingEnabledAt,
  panBounds,
  wrapIndex,
} from '../imageZoom';

/** A 1024 x 1024 px desktop gallery stage, the frame the PDP viewer was tuned on. */
const W = 1024;
const H = 1024;

describe('zoom scale', () => {
  it('opens and stays within fit and max', () => {
    expect(clampScale(MIN_SCALE)).toBe(MIN_SCALE);
    expect(clampScale(0.2)).toBe(MIN_SCALE);
    expect(clampScale(-5)).toBe(MIN_SCALE);
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(2.5)).toBe(2.5);
  });

  /** An unmeasurable gesture resolves to fit, never max — a dropped input must not jump to full zoom. */
  it('treats any non-finite scale as fit', () => {
    expect(clampScale(NaN)).toBe(MIN_SCALE);
    expect(clampScale(Infinity)).toBe(MIN_SCALE);
    expect(clampScale(-Infinity)).toBe(MIN_SCALE);
  });

  it('double-click toggles in and back out', () => {
    expect(nextDoubleTapScale(MIN_SCALE)).toBe(DOUBLE_TAP_SCALE);
    expect(nextDoubleTapScale(DOUBLE_TAP_SCALE)).toBe(MIN_SCALE);
    expect(nextDoubleTapScale(MAX_SCALE)).toBe(MIN_SCALE);
    /* Floating-point drift just above fit is still fit, or a double-click would no-op. */
    expect(nextDoubleTapScale(1.005)).toBe(DOUBLE_TAP_SCALE);
  });
});

describe('pan bounds', () => {
  it('allows no movement at fit — there is no overflow to reveal', () => {
    expect(panBounds(MIN_SCALE, W, H)).toEqual({ maxX: 0, maxY: 0 });
    /* A clamp toward zero from a negative drag yields -0 unless normalised; assert the identity so
       a -0 cannot creep back into a transform. */
    const atFit = clampPan(200, -300, MIN_SCALE, W, H);
    expect(atFit).toEqual({ x: 0, y: 0 });
    expect(Object.is(atFit.y, -0)).toBe(false);
  });

  it('allows half the overflow in each direction once zoomed', () => {
    expect(panBounds(2, W, H)).toEqual({ maxX: W / 2, maxY: H / 2 });
    expect(panBounds(3, W, H)).toEqual({ maxX: W, maxY: H });
  });

  it('clamps a drag so the photo edge cannot pass the screen edge', () => {
    expect(clampPan(5000, 5000, 2, W, H)).toEqual({ x: W / 2, y: H / 2 });
    expect(clampPan(-5000, -5000, 2, W, H)).toEqual({ x: -W / 2, y: -H / 2 });
    /* Inside the limit the drag is passed through untouched. */
    expect(clampPan(40, -60, 2, W, H)).toEqual({ x: 40, y: -60 });
  });

  it('never returns NaN', () => {
    expect(clampPan(NaN, NaN, 2, W, H)).toEqual({ x: 0, y: 0 });
  });
});

describe('paging handover', () => {
  it('lets a horizontal drag page only at fit', () => {
    expect(pagingEnabledAt(MIN_SCALE)).toBe(true);
    expect(pagingEnabledAt(1.005)).toBe(true);
    expect(pagingEnabledAt(1.5)).toBe(false);
    expect(pagingEnabledAt(MAX_SCALE)).toBe(false);
  });
});

describe('focal zoom (keep the point under the cursor fixed)', () => {
  it('holds the stage centre in place when zooming at the centre', () => {
    expect(focalPan({ x: 0, y: 0 }, 1, 2, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('pulls the pan so an off-centre point stays under the cursor', () => {
    /* From fit (pan 0), pointer 100px right of centre, zooming 1→2: the content point under the
       cursor is at content-x 100; at 2× it would land at 200, so the pan shifts -100 to hold it. */
    expect(focalPan({ x: 0, y: 0 }, 1, 2, { x: 100, y: 0 })).toEqual({ x: -100, y: 0 });
  });

  it('is the inverse of itself across a round trip back to fit', () => {
    const zin = focalPan({ x: 0, y: 0 }, 1, 2, { x: 100, y: 40 });
    const out = focalPan(zin, 2, 1, { x: 100, y: 40 });
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeCloseTo(0);
  });
});

describe('index wrap (web prev/next wraps, unlike the app paged list)', () => {
  it('wraps past both ends', () => {
    expect(wrapIndex(0, 3)).toBe(0);
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(4, 3)).toBe(1);
    expect(wrapIndex(-4, 3)).toBe(2);
  });

  it('is safe for an empty or single list', () => {
    expect(wrapIndex(0, 0)).toBe(0);
    expect(wrapIndex(-1, 1)).toBe(0);
    expect(wrapIndex(5, 1)).toBe(0);
  });
});
