'use client';

/**
 * Shared checkout primitives — all built from the existing design tokens (brand red, ink,
 * surface, signal), Inter, rounded-xl, subtle borders. No new colors, no heavy shadows.
 */

/** Shimmer skeleton block (uses Tailwind's animate-pulse on a surface tone). */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-ink/[0.06] ${className}`} />;
}

/** Compact, on-brand trust row — the reasons to complete the order. Same tone as the site. */
export function TrustStrip() {
  const items = [
    { icon: <Lock />, label: 'Secure payment' },
    { icon: <Doc />, label: 'GST invoice' },
    { icon: <Return />, label: 'Easy returns' },
  ];
  return (
    <ul className="flex items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-alt px-4 py-3">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2 text-[12px] font-medium text-ink-soft">
          <span className="text-brand">{it.icon}</span>
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Mobile sticky action bar (total + primary CTA), always in thumb reach. Hidden on desktop,
 * where the summary card carries the CTA. Sits above the safe-area inset.
 */
export function StickyBar({
  primaryLabel,
  onPrimary,
  href,
  disabled,
  loading,
  amountLabel,
  amount,
  note,
  navOffset,
  busy,
}: {
  primaryLabel: string;
  onPrimary?: () => void;
  href?: string;
  disabled?: boolean;
  loading?: boolean;
  amountLabel?: string;
  amount?: string;
  note?: string;
  /** Raise the bar above the mobile bottom tab-bar (h-14 + safe-area) on routes where that nav is
   *  visible (e.g. /cart). Omit on routes where BottomNav is hidden (e.g. /checkout) so it sits flush. */
  navOffset?: boolean;
  /** Recalculation in flight — dim the amount so a transiently-stale total doesn't read as final (C1). */
  busy?: boolean;
}) {
  const cta = (
    <button
      type="button"
      onClick={onPrimary}
      disabled={disabled || loading}
      className="flex h-12 min-w-[9.5rem] items-center justify-center rounded-xl bg-brand px-6 text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40"
    >
      {loading ? 'Please wait…' : primaryLabel}
      {!loading && <ArrowRight className="ml-1.5 h-4 w-4" />}
    </button>
  );
  return (
    <div
      className={`fixed inset-x-0 z-40 border-t border-surface-border bg-surface/95 backdrop-blur sm:hidden ${
        navOffset
          ? 'bottom-[calc(3.5rem+env(safe-area-inset-bottom))]' // sit above the 56px BottomNav + its safe-area
          : 'bottom-0 pb-[env(safe-area-inset-bottom)]'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className={`min-w-0 ${busy ? 'opacity-50 transition-opacity' : 'transition-opacity'}`} aria-busy={busy || undefined}>
          {amount ? (
            <>
              <div className="truncate text-[11px] font-medium uppercase tracking-wide text-ink-muted">{amountLabel ?? 'Total'}</div>
              <div className="text-lg font-bold leading-tight tabular-nums text-ink">{amount}</div>
              {note && <div className="truncate text-[11px] text-ink-muted">{note}</div>}
            </>
          ) : (
            <div className="text-[13px] text-ink-muted">{note}</div>
          )}
        </div>
        {href && !onPrimary ? (
          <a
            href={disabled ? undefined : href}
            aria-disabled={disabled}
            className={`flex h-12 min-w-[9.5rem] items-center justify-center rounded-xl px-6 text-[15px] font-semibold text-white transition active:scale-[0.98] ${
              disabled ? 'pointer-events-none bg-brand/40' : 'bg-brand'
            }`}
          >
            {primaryLabel}
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </a>
        ) : (
          cta
        )}
      </div>
    </div>
  );
}

function Lock() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>); }
function Doc() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /></svg>); }
function Return() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 7v6h6" /><path d="M3.5 13a9 9 0 1 0 2.3-9.3L3 6" /></svg>); }
function ArrowRight({ className = '' }: { className?: string }) { return (<svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>); }
