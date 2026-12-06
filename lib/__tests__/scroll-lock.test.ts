import { afterEach, describe, expect, it } from 'vitest';
import { lockScroll, unlockScroll, _resetScrollLock, type ScrollLockTarget } from '../scroll-lock';

const makeBody = (overflow = ''): ScrollLockTarget => ({ style: { overflow } });
afterEach(() => _resetScrollLock());

describe('scroll-lock (reference counted)', () => {
  it('locks on first open and restores on close', () => {
    const body = makeBody('');
    lockScroll(body);
    expect(body.style.overflow).toBe('hidden');
    unlockScroll(body);
    expect(body.style.overflow).toBe('');
  });

  it('OVERLAPPING sheets: stays locked until the LAST one closes, then restores the pre-lock value', () => {
    const body = makeBody('');
    lockScroll(body);          // drawer opens
    lockScroll(body);          // login modal opens while drawer is still closing
    expect(body.style.overflow).toBe('hidden');
    unlockScroll(body);        // drawer finishes closing
    expect(body.style.overflow).toBe('hidden'); // still locked — modal is open
    unlockScroll(body);        // modal closes
    expect(body.style.overflow).toBe(''); // restored to the genuine pre-lock value (the old bug left 'hidden')
  });

  it('a nested open never re-captures "hidden" as the value to restore', () => {
    const body = makeBody('scroll'); // some pre-existing overflow
    lockScroll(body);
    lockScroll(body);
    unlockScroll(body);
    unlockScroll(body);
    expect(body.style.overflow).toBe('scroll'); // the original, not 'hidden'
  });

  it('self-heals a body left stuck at "hidden": never restores the stale lock value', () => {
    const body = makeBody('hidden'); // a previous build/hot-update left it locked at rest
    lockScroll(body);
    expect(body.style.overflow).toBe('hidden');
    unlockScroll(body);
    expect(body.style.overflow).toBe(''); // coerced to default, not back to the stuck 'hidden'
  });

  it('is defensive against an extra unlock (never underflows or clobbers)', () => {
    const body = makeBody('');
    unlockScroll(body);        // no active lock → no-op
    expect(body.style.overflow).toBe('');
    lockScroll(body);
    unlockScroll(body);
    unlockScroll(body);        // extra unlock ignored
    expect(body.style.overflow).toBe('');
  });
});
