'use client';

import type { ReactNode } from 'react';

/**
 * Shared presentational state blocks — one consistent look for empty / loading / error / offline
 * across catalog, cart, account, orders and support. Generalises the catalog-only `CatalogError` /
 * `CatalogSkeleton` so every surface tells the same visual story.
 *
 * `OfflineState` deliberately encodes the New App's load-bearing rule: **absence of data is a PAUSED
 * request, not an empty result.** Screens must branch on offline BEFORE showing an empty state, or
 * they tell a customer "you have no orders / no balance" when the request simply never ran.
 */

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-surface-border bg-surface px-6 py-16 text-center">{children}</div>
  );
}

function RetryButton({ onRetry, label = 'Retry' }: { onRetry: () => void; label?: string }) {
  return (
    <button
      onClick={onRetry}
      className="mt-5 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
    >
      {label}
    </button>
  );
}

/** Nothing matched / nothing here yet. `action` is typically a Link ("Browse parts"). */
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <Shell>
      <p className="text-base font-semibold text-ink">{title}</p>
      {description && <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </Shell>
  );
}

/** The request FAILED (did not run) — recoverable, never "no results". */
export function ErrorState({
  title = 'Something went wrong',
  description = 'This didn’t load — it’s not that nothing matched. Please try again in a moment.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <Shell>
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">{description}</p>
      {onRetry && <RetryButton onRetry={onRetry} />}
    </Shell>
  );
}

/** The request is PAUSED because the device is offline — distinct from empty. */
export function OfflineState({ onRetry }: { onRetry?: () => void }) {
  return (
    <Shell>
      <p className="text-base font-semibold text-ink">You appear to be offline</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">
        We couldn’t load this because the request is paused, not because it’s empty. Reconnect and try again.
      </p>
      {onRetry && <RetryButton onRetry={onRetry} label="Try again" />}
    </Shell>
  );
}

/** Generic loading placeholder — a stack of shimmer rows. */
export function LoadingState({ rows = 6, label = 'Loading…' }: { rows?: number; label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 w-full animate-pulse rounded-card bg-surface-strong" />
      ))}
    </div>
  );
}
