import { afterEach, describe, expect, it } from 'vitest';
import {
  captureCashfreeScroll,
  restoreCashfreeScroll,
  _hasCashfreeScrollSnapshot,
  _resetCashfreeScroll,
  type StyleMap,
} from '../cashfree-scroll';

/**
 * AKT-CFSCROLL — the Cashfree v3 `_modal` locks `document.body` scroll on open and restores it only via
 * its own close; V2 dismisses the sheet by REMOVING the modal container, so without this snapshot/restore
 * the body is left scroll-locked until a reload (the reported mobile "cannot scroll after Cashfree
 * return" defect). These cover the pure capture/restore contract without a DOM.
 */
afterEach(() => _resetCashfreeScroll());

// A fresh at-rest body: no scroll-lock, plus an unrelated inline style the fix must never disturb.
const restBody = (): StyleMap => ({ overflow: '', position: '', top: '', '--app-header-h': '57px' });
const restHtml = (): StyleMap => ({ overflow: '', '--app-header-h': '57px' });

describe('cashfree-scroll (snapshot + restore)', () => {
  it('restores body overflow:hidden set by the SDK back to its at-rest value (the core bug)', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html);     // before the sheet opens
    body.overflow = 'hidden';              // SDK locks background scroll while the sheet is open
    restoreCashfreeScroll(body, html);     // we dismiss the sheet → undo the lock
    expect(body.overflow).toBe('');        // scrollable again
  });

  it('restores the iOS position:fixed/top technique too, not only overflow', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html);
    body.position = 'fixed';
    body.top = '-420px';
    body.width = '100%';
    restoreCashfreeScroll(body, html);
    expect(body.position).toBe('');
    expect(body.top).toBe('');
    expect(body.width).toBe('');
  });

  it('never disturbs CSS custom properties or other inline styles (precise undo, not a blanket reset)', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html);
    body.overflow = 'hidden';
    restoreCashfreeScroll(body, html);
    expect(body['--app-header-h']).toBe('57px'); // untouched
    expect(html['--app-header-h']).toBe('57px'); // untouched
  });

  it('preserves a genuine pre-existing value instead of blanking it', () => {
    const body: StyleMap = { overflow: 'auto', position: '', top: '' }; // app genuinely set overflow:auto
    const html = restHtml();
    captureCashfreeScroll(body, html);
    body.overflow = 'hidden'; // SDK lock
    restoreCashfreeScroll(body, html);
    expect(body.overflow).toBe('auto'); // restored to the real pre-sheet value, not ''
  });

  it('restore is idempotent — a second call is a no-op and cannot re-clobber the body', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html);
    body.overflow = 'hidden';
    restoreCashfreeScroll(body, html);
    body.overflow = 'auto';           // a later legitimate change
    restoreCashfreeScroll(body, html); // no snapshot held → must do nothing
    expect(body.overflow).toBe('auto');
    expect(_hasCashfreeScrollSnapshot()).toBe(false);
  });

  it('restore with no snapshot never writes (safe to call on any return path)', () => {
    const body = restBody();
    const html = restHtml();
    body.overflow = 'hidden'; // stuck for some other reason, but we never captured
    restoreCashfreeScroll(body, html);
    expect(body.overflow).toBe('hidden'); // untouched — we only undo what WE snapshotted
  });

  it('a second capture while a snapshot is held is ignored (never captures the SDK locked state)', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html); // at-rest overflow ''
    body.overflow = 'hidden';          // SDK locks
    captureCashfreeScroll(body, html); // must be ignored — the held snapshot is the at-rest one
    restoreCashfreeScroll(body, html);
    expect(body.overflow).toBe('');    // restored to '' (at rest), NOT 'hidden'
  });

  it('clears the snapshot after restore so the next excursion captures afresh', () => {
    const body = restBody();
    const html = restHtml();
    captureCashfreeScroll(body, html);
    expect(_hasCashfreeScrollSnapshot()).toBe(true);
    restoreCashfreeScroll(body, html);
    expect(_hasCashfreeScrollSnapshot()).toBe(false);
  });
});
