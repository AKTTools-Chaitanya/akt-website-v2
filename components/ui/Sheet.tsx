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

// The positioning LAYER (holds the panel). `pointer-events-none` so taps on its empty area fall through
// to the full-screen backdrop behind it (tap-outside-to-close); the panel re-enables pointer events.
const CONTAINER: Record<Variant, string> = {
  // Bottom sheet on mobile, centred dialog on >=sm. Anchored to the TOP with an explicit height
  // (`--sheet-vh`) + `translateY(--sheet-top)` so the layer maps onto the visual viewport and tracks the
  // on-screen keyboard (see the keyboard effect) — `items-end` then rests the panel exactly on the
  // keyboard's top edge. Height/transform default to the full viewport (inert on desktop / no keyboard).
  sheet: 'fixed inset-x-0 top-0 z-[60] flex items-end justify-center sm:items-center pointer-events-none',
  // right-edge full-height slide-over — used by the cart.
  drawer: 'fixed inset-0 z-[60] pointer-events-none',
};

const PANEL: Record<Variant, string> = {
  sheet:
    'pointer-events-auto relative w-full max-w-sm overflow-y-auto rounded-t-2xl bg-surface shadow-hover outline-none ' +
    // The positioning layer is already sized to the space above the keyboard, so the panel simply fills it
    // (and scrolls internally — D-02) and is capped on desktop where the layer is the whole viewport.
    'max-h-full sm:max-h-[90dvh] sm:rounded-2xl pb-[env(safe-area-inset-bottom)]',
  drawer:
    'pointer-events-auto absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-hover outline-none',
};

// Enter target vs resting(closed) transform for each variant.
const SHOWN: Record<Variant, string> = { sheet: 'translate-y-0 opacity-100', drawer: 'translate-x-0' };
const HIDDEN: Record<Variant, string> = { sheet: 'translate-y-4 opacity-0 sm:translate-y-2', drawer: 'translate-x-full' };

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Sheet({
  open,
  onClose,
  variant = 'sheet',
  labelledBy,
  ariaLabel,
  panelClassName = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  variant?: Variant;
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

  // Restore focus to the trigger once fully unmounted.
  useEffect(() => {
    if (mounted) return;
    restoreRef.current?.focus?.();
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
    if (!mounted || variant !== 'sheet') return;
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
  }, [mounted, variant]);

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
      {/* Positioning layer — for the sheet variant it is mapped onto the visual viewport (height +
          translateY) so it covers exactly the area above the on-screen keyboard; `items-end` then rests the
          panel on the keyboard. Defaults to the full viewport (drawer, desktop, no keyboard). It is
          pointer-events-none so taps on its empty area fall through to the backdrop above. */}
      <div
        className={CONTAINER[variant]}
        role="presentation"
        style={
          variant === 'sheet'
            ? {
                height: 'var(--sheet-vh, 100dvh)',
                transform: 'translateY(var(--sheet-top, 0px))',
                transition: 'height 160ms ease-out, transform 160ms ease-out',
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
          className={`${PANEL[variant]} transition-[transform,opacity] duration-200 ease-out ${
            shown ? SHOWN[variant] : HIDDEN[variant]
          } ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
