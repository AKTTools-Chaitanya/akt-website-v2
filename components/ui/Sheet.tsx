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

// Container positions the panel; backdrop + panel animate off these.
const CONTAINER: Record<Variant, string> = {
  // bottom sheet on mobile, centred dialog on >=sm — used by sign-in, filters, etc.
  sheet: 'fixed inset-0 z-[60] flex items-end justify-center sm:items-center',
  // right-edge full-height slide-over — used by the cart.
  drawer: 'fixed inset-0 z-[60]',
};

const PANEL: Record<Variant, string> = {
  sheet:
    'relative w-full max-w-sm overflow-y-auto rounded-t-2xl bg-surface shadow-hover outline-none ' +
    // max-height is the visible area above the keyboard: `--kb-inset` is 0 with no keyboard, so this is
    // 92dvh as before; when the keyboard is up the panel shrinks and scrolls internally (D-02) instead
    // of being pushed behind it.
    'max-h-[calc(92dvh-var(--kb-inset,0px))] sm:rounded-2xl pb-[env(safe-area-inset-bottom)]',
  drawer:
    'absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-hover outline-none',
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

  // Keyboard-aware positioning via the VisualViewport API (F2). When the on-screen keyboard opens, the
  // visual viewport shrinks while the layout viewport (and `position: fixed`) stays put, so a bottom
  // sheet anchored with `items-end` would sit BEHIND the keyboard. We publish the keyboard height as
  // `--kb-inset` and lift the sheet by exactly that much — tracking the keyboard on both Android Chrome
  // and iOS Safari, with the layout viewport left stable so nothing behind the sheet reflows. The inset
  // is 0 whenever there is no keyboard (or no VisualViewport support), so this is inert on desktop.
  useEffect(() => {
    if (!mounted || variant !== 'sheet') return;
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        root.style.setProperty('--kb-inset', `${kb}px`);
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--kb-inset');
    };
  }, [mounted, variant]);

  if (!mounted || typeof document === 'undefined') return null;

  // Portal to <body> so the fixed-position overlay escapes ANY ancestor containing block — a parent
  // with transform / filter / backdrop-filter (e.g. the sticky, backdrop-blurred Header) would
  // otherwise trap `position: fixed` to that parent's box instead of the viewport.
  return createPortal(
    <div
      className={CONTAINER[variant]}
      role="presentation"
      // Lift the bottom sheet above the on-screen keyboard (F2). `items-end` aligns the panel to the
      // container's content-box bottom, so padding-bottom = keyboard height raises it by exactly that.
      // Inert for the drawer and whenever `--kb-inset` is 0 (no keyboard / desktop).
      style={variant === 'sheet' ? { paddingBottom: 'var(--kb-inset, 0px)' } : undefined}
    >
      <div
        aria-hidden
        onClick={onClose}
        className={`absolute inset-0 bg-ink/40 transition-opacity duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`}
      />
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
    </div>,
    document.body,
  );
}
