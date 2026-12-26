'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll, unlockScroll } from '@/lib/scroll-lock';

/**
 * Shared modal/sheet primitive — the single accessible dialog the whole site routes through
 * (LoginModal, CartDrawer, the catalog FilterSheet, future top-up/order sheets). It replaces the
 * hand-rolled, inconsistent modals flagged in the G3.1 audit:
 *   - D-02  the sign-in sheet had no max-height / internal scroll, so the OTP step (or the on-screen
 *           keyboard) pushed the CTA off-screen. The `sheet` variant is `max-h` + `overflow-y-auto`.
 *   - D-04  the cart drawer stayed mounted + focusable when "closed" (only translated off-screen).
 *           This primitive UNMOUNTS on close, so nothing behind-the-scenes is tabbable/SR-reachable.
 *   - D-05  modals weren't real dialogs. This sets role="dialog" + aria-modal, traps focus, locks
 *           body scroll, restores focus to the trigger, and closes on Esc / backdrop.
 * Enter/exit are animated (translate+fade) via a mount→show→unmount cycle, so closing still slides
 * out before the content leaves the DOM.
 */

type Variant = 'sheet' | 'drawer';
/** Where the panel rests. `bottom` is a keyboard-tracking bottom sheet; `top` pins it near the top like
 *  the production login so the on-screen keyboard just overlays the space below it and nothing moves. */
type Anchor = 'bottom' | 'top';

// The positioning LAYER (holds the panel). `pointer-events-none` so taps on its empty area fall through
// to the full-screen backdrop behind it (tap-outside-to-close); the panel re-enables pointer events.
function containerClass(variant: Variant, anchor: Anchor, fullBleed: boolean, fullScreen: boolean): string {
  // right-edge full-height slide-over — used by the cart.
  if (variant === 'drawer') return 'fixed inset-0 z-[60] pointer-events-none';
  // FULL-SCREEN (add-address): top-pinned; its height tracks the VISIBLE viewport (inline style, see the
  // full-screen effect) so a docked footer rests just above the on-screen keyboard. Because the top stays at
  // 0 and only the bottom edge moves with the keyboard, the screen can never jump or leave a gap above it
  // (the bug the old bottom-anchored full-screen had). Fills the viewport on mobile; a centred card on >=sm.
  if (anchor === 'top' && fullScreen) return 'fixed inset-x-0 top-0 z-[60] flex justify-center pointer-events-none sm:items-center sm:p-6';
  // FULL-BLEED top panel (search): edge-to-edge, fills the whole viewport — a search SCREEN, not a card.
  if (anchor === 'top' && fullBleed) return 'fixed inset-0 z-[60] flex pointer-events-none';
  if (anchor === 'top')
    // TOP-anchored (prod-style, jump-proof): the panel sits near the top in a normally-scrolling layer and
    // does NOT track the keyboard at all. The keyboard simply overlays the empty space below the form, so
    // nothing ever repositions when it opens, closes, or changes between the phone and OTP steps. Scrolls
    // when the form is taller than the space above the keyboard. Centred on >=sm.
    return 'fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto overscroll-contain px-3 py-3 sm:items-center sm:py-6 pointer-events-none';
  // BOTTOM sheet on mobile, centred dialog on >=sm. The layer is mapped onto the visual viewport (explicit
  // height `--sheet-vh` + `translateY(--sheet-top)`; see the keyboard effect) so `items-end` rests the
  // panel on the keyboard's top edge. Height/transform default to the full viewport (inert on desktop).
  return 'fixed inset-x-0 top-0 z-[60] flex items-end justify-center sm:items-center pointer-events-none';
}

function panelClass(variant: Variant, anchor: Anchor, fullBleed: boolean, fullScreen: boolean): string {
  if (variant === 'drawer')
    return 'pointer-events-auto absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-hover outline-none';
  // FULL-SCREEN add-address: an opaque column that fills the (viewport-height-tracking) layer, so the header
  // stays pinned at the top and the child's docked footer sits at the bottom, just above the keyboard.
  // Reverts to a centred card on >=sm so desktop is a normal dialog.
  if (anchor === 'top' && fullScreen)
    return (
      'pointer-events-auto relative flex h-full w-full flex-col overflow-hidden bg-surface outline-none ' +
      'pb-[env(safe-area-inset-bottom)] sm:h-auto sm:max-h-[90dvh] sm:max-w-md sm:rounded-2xl sm:shadow-hover'
    );
  // Full-bleed: an opaque full-screen column (no card, no rounding) — the child owns the header + list.
  if (anchor === 'top' && fullBleed)
    return 'pointer-events-auto relative flex h-full w-full flex-col overflow-hidden bg-surface outline-none';
  if (anchor === 'top')
    // A rounded card (all corners) — it is not glued to a screen edge. Caps to the layer and scrolls inside.
    return 'pointer-events-auto relative w-full max-w-sm overflow-y-auto rounded-2xl bg-surface shadow-hover outline-none max-h-full';
  return (
    'pointer-events-auto relative w-full max-w-sm overflow-y-auto rounded-t-2xl bg-surface shadow-hover outline-none ' +
    'max-h-full sm:max-h-[90dvh] sm:rounded-2xl pb-[env(safe-area-inset-bottom)]'
  );
}

// Enter target vs resting(closed) transform.
function shownClass(variant: Variant): string {
  return variant === 'drawer' ? 'translate-x-0' : 'translate-y-0 opacity-100';
}
function hiddenClass(variant: Variant, anchor: Anchor, fullBleed: boolean, fullScreen: boolean): string {
  if (variant === 'drawer') return 'translate-x-full';
  // A full-screen / full-bleed screen just fades (no translate — a whole-viewport panel sliding looks wrong).
  if (anchor === 'top') return fullBleed || fullScreen ? 'opacity-0' : '-translate-y-4 opacity-0';
  return 'translate-y-4 opacity-0 sm:translate-y-2';
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Sheet({
  open,
  onClose,
  variant = 'sheet',
  anchor = 'bottom',
  fullBleed = false,
  fullScreen = false,
  labelledBy,
  ariaLabel,
  panelClassName = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  variant?: Variant;
  /** `bottom` (default): keyboard-tracking bottom sheet. `top`: pinned near the top like the production
   *  login, so the keyboard overlays the space below the form and nothing tracks it (jump-proof). */
  anchor?: Anchor;
  /** Only with `anchor="top"`: fill the whole viewport edge-to-edge as an opaque screen (no card/rounding/
   *  gutter) — used by the full-screen search so the input + results read as ONE surface, like the app. */
  fullBleed?: boolean;
  /** Use with `anchor="top"`: a TOP-pinned full-screen column whose height tracks the visible viewport, so a
   *  docked footer sits just above the on-screen keyboard and the screen never jumps or leaves a gap (the
   *  add-address flow). It covers the page beneath it — no second CTA shows through. Centred card on >=sm. */
  fullScreen?: boolean;
  /** id of the heading element inside — gives the dialog an accessible name. */
  labelledBy?: string;
  /** fallback name when there is no visible heading to point at. */
  ariaLabel?: string;
  panelClassName?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  // Mount→show on open; show=false→unmount (after the exit transition) on close.
  useEffect(() => {
    if (open) {
      restoreRef.current = (document.activeElement as HTMLElement) ?? null;
      setMounted(true);
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    if (mounted) {
      setShown(false);
      const t = setTimeout(() => setMounted(false), 220);
      return () => clearTimeout(t);
    }
  }, [open, mounted]);

  // Lock background scroll while anything is mounted. Reference-counted (lib/scroll-lock) so OVERLAPPING
  // sheets can't leave the body stuck: tapping "Checkout" in the cart drawer closes it (its exit
  // animation keeps it mounted ~220ms) while the checkout route opens the login modal — with a
  // per-instance capture/restore the modal recorded the drawer's `overflow:hidden` as the value to
  // restore and reapplied it on close, permanently locking the page. Counting restores the body only
  // when the LAST sheet closes, to the value captured before any sheet locked it.
  useEffect(() => {
    if (!mounted) return;
    lockScroll(document.body);
    return () => unlockScroll(document.body);
  }, [mounted]);

  // Focus management + trap + Esc, active while mounted.
  useEffect(() => {
    if (!mounted) return;
    const panel = panelRef.current;
    const list = () =>
      panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null) : [];

    // Respect an inner autoFocus; otherwise focus the first control, else the panel.
    if (panel && !panel.contains(document.activeElement)) {
      (list()[0] ?? panel).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = list();
      if (f.length === 0) {
        e.preventDefault();
        panel?.focus();
        return;
      }
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [mounted, onClose]);

  // Restore focus to the trigger once fully unmounted. `preventScroll` so restoring focus never
  // yanks the page to bring the trigger into view — a trigger below the fold (or one replaced by
  // post-action content, e.g. the account gate's "Sign in" after login) must not cause a scroll jump.
  useEffect(() => {
    if (mounted) return;
    restoreRef.current?.focus?.({ preventScroll: true });
  }, [mounted]);

  // Keyboard-aware positioning (F2) — size the positioning layer to the area above the on-screen keyboard
  // so a bottom sheet rests exactly on it, identically on every step, with nothing visible moving.
  //
  // The measurement that matters is the ABOVE-KEYBOARD HEIGHT. With `interactive-widget=resizes-content`
  // (set in app/layout.tsx), Android Chrome shrinks the LAYOUT viewport to exactly that, so
  // `window.innerHeight` is the authoritative value — and crucially it is the SAME for the phone field and
  // the 6 OTP boxes, where `visualViewport.height` wobbles as the autofill suggestion strip appears and
  // disappears (that wobble was the residual phone->OTP "jump"). iOS Safari ignores `resizes-content` and
  // keeps the layout viewport, so there we fall back to the visual viewport. We take the MIN of the two
  // (plus any visual-viewport pan offset) so one formula is correct in every case:
  //   above-keyboard height = min(innerHeight, visualViewport.height + visualViewport.offsetTop)
  // and `translateY(visualViewport.offsetTop)` cancels the pan on the rare device that still pans.
  //
  // HOLD across step transitions — the key to "no jump": a multi-step sheet (phone -> OTP -> email) blurs
  // one input before the next auto-focuses, and the network step ("Sending…") can keep the keyboard closed
  // for a second or more. If the layer grew back each time, the panel would drop to the bottom and spring
  // back. So once the keyboard has opened we HOLD the keyboard-open size through brief closes (the keyboard
  // always returns within the flow) and only follow it back open. Cleanup clears the vars on close.
  useEffect(() => {
    if (!mounted || variant !== 'sheet' || anchor !== 'bottom') return; // top anchor never tracks the keyboard
    const root = document.documentElement;
    const vv = window.visualViewport;
    const setVars = (h: number, top: number) => {
      root.style.setProperty('--sheet-vh', `${Math.round(h)}px`);
      root.style.setProperty('--sheet-top', `${Math.round(top)}px`);
    };
    const clear = () => {
      root.style.removeProperty('--sheet-vh');
      root.style.removeProperty('--sheet-top');
    };
    // Full (no-keyboard) height captured at mount — the sheet opens from a tap, so the keyboard is down.
    const baseH = window.innerHeight;
    let raf = 0;
    let heldOpen = false; // once the keyboard has opened, hold the open size through brief closes
    const KB_OPEN = 120; // px of lost height that counts as "keyboard up"
    // Pick the authoritative above-keyboard height. Prefer innerHeight (resizes-content shrank the layout
    // to exactly the right value — Android); if it did NOT shrink but the visual viewport did, we're on
    // iOS / a device that only resizes-visual, so use visualViewport (and its pan offset).
    const measure = () => {
      const ih = window.innerHeight;
      if (baseH - ih > KB_OPEN) return { above: ih, top: 0, open: true }; // resizes-content (Android)
      if (vv && baseH - vv.height > KB_OPEN) return { above: vv.height, top: vv.offsetTop, open: true }; // iOS / pan
      return { above: ih, top: 0, open: false }; // keyboard down
    };
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const { above, top, open } = measure();
        if (open) {
          heldOpen = true;
          setVars(above, top); // keyboard up — layer covers exactly the area above it
        } else if (!heldOpen) {
          setVars(above, top); // keyboard never opened — track normally (e.g. rotation)
        }
        // else: keyboard briefly closed mid-flow — HOLD the last open size (no update) to avoid the jump.
      });
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update); // resizes-content changes innerHeight, not always vv
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      clear();
    };
  }, [mounted, variant, anchor]);

  // FULL-SCREEN height tracking — keep the top-pinned panel as tall as the area above the on-screen
  // keyboard, so its bottom edge (and the docked footer on it) rest just above the keyboard, while the top
  // stays at 0 so the screen can never float at the bottom with a gap above it.
  //
  // STABLE-WHILE-TYPING (the fix for the "fluctuation while entering a name"): we size to the VISIBLE
  // viewport, but once the keyboard is up we only ever adopt a SMALLER height and never grow back until the
  // keyboard fully closes. Android Chrome nudges `visualViewport.height` up and down by ~40–60px as the
  // autofill / word-suggestion strip appears and disappears between keystrokes; the previous version bound
  // the panel height straight to that value THROUGH a CSS transition, so every nudge re-animated the whole
  // panel and its footer — the visible jump. Holding the minimum keyboard-open height (and dropping the
  // transition, see the layer style) makes that wobble a no-op: the footer stays put while you type. On a
  // real keyboard open the height follows the keyboard's own slide (many rAF ticks), and on close it returns
  // to full in one step. `baseH` refreshes whenever the keyboard is down, so rotation re-measures. Desktop
  // has no keyboard, so this stays at the window height and the centred card ignores it — inert there.
  useEffect(() => {
    if (!mounted || !fullScreen) return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    const apply = (h: number, top: number) => {
      root.style.setProperty('--fs-vh', `${Math.round(h)}px`);
      root.style.setProperty('--fs-top', `${Math.round(top)}px`);
    };
    if (!vv) {
      apply(window.innerHeight, 0);
      return () => {
        root.style.removeProperty('--fs-vh');
        root.style.removeProperty('--fs-top');
      };
    }
    const KB_OPEN = 120; // px of lost height that counts as "keyboard up"
    let baseH = window.innerHeight; // full height while the keyboard is down (refreshed on rotation)
    let heldH = baseH; // the stable height applied while the keyboard is up
    let kbUp = false;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = vv.height;
        const top = vv.offsetTop;
        const keyboardUp = baseH - h > KB_OPEN;
        if (!keyboardUp) {
          // keyboard down (or never opened / rotated): track the full viewport and reset the hold.
          baseH = h;
          heldH = h;
          kbUp = false;
          apply(h, 0);
          return;
        }
        // keyboard up: adopt only a SMALLER height, never grow until it closes, so the suggestion-strip
        // wobble can't move the panel or the footer.
        if (!kbUp || h < heldH) {
          heldH = h;
          kbUp = true;
        }
        apply(heldH, top);
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      root.style.removeProperty('--fs-vh');
      root.style.removeProperty('--fs-top');
    };
  }, [mounted, fullScreen]);

  if (!mounted || typeof document === 'undefined') return null;

  // Portal to <body> so the fixed-position overlay escapes ANY ancestor containing block — a parent
  // with transform / filter / backdrop-filter (e.g. the sticky, backdrop-blurred Header) would
  // otherwise trap `position: fixed` to that parent's box instead of the viewport.
  return createPortal(
    <div role="presentation">
      {/* Full-screen backdrop — stays over the WHOLE viewport (not just the keyboard-mapped layer) so no
          undimmed strip flashes where the keyboard is animating. Tapping it closes the sheet. */}
      <div
        aria-hidden
        onClick={onClose}
        className={`pointer-events-auto fixed inset-0 z-[60] bg-ink/40 transition-opacity duration-200 ${
          shown ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {/* Positioning layer. For a BOTTOM sheet it is mapped onto the visual viewport (height + translateY)
          so it tracks the keyboard; for a TOP anchor (and drawer / desktop) it is the full, normally
          scrolling viewport. pointer-events-none so taps on its empty area fall through to the backdrop. */}
      <div
        className={containerClass(variant, anchor, fullBleed, fullScreen)}
        role="presentation"
        style={
          variant === 'sheet' && anchor === 'bottom'
            ? {
                height: 'var(--sheet-vh, 100dvh)',
                transform: 'translateY(var(--sheet-top, 0px))',
                transition: 'height 160ms ease-out, transform 160ms ease-out',
              }
            : fullScreen
              ? {
                  // Top-pinned; height = area above the keyboard, translated by any visual-viewport pan (see
                  // the full-screen effect). NO height transition on purpose: the effect already holds a
                  // stable height while typing, and animating height made the autofill-strip wobble visible.
                  // On >=sm these vars still hold the window height, and the centred card ignores the height,
                  // so desktop is unaffected.
                  height: 'var(--fs-vh, 100dvh)',
                  transform: 'translateY(var(--fs-top, 0px))',
                }
              : undefined
        }
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          aria-label={labelledBy ? undefined : ariaLabel}
          tabIndex={-1}
          className={`${panelClass(variant, anchor, fullBleed, fullScreen)} transition-[transform,opacity] duration-200 ease-out ${
            shown ? shownClass(variant) : hiddenClass(variant, anchor, fullBleed, fullScreen)
          } ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
