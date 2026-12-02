'use client';

import { useRouter } from 'next/navigation';

/**
 * Retryable error state for search/listing — shown ONLY when the search did not RUN (api-app-search
 * returned a failure, not an empty set). It never reads as "no results", so a transient backend blip
 * is recoverable with one tap instead of looking like a dead-end empty query.
 */
export function CatalogError({ heading = 'Search' }: { heading?: string }) {
  const router = useRouter();
  return (
    <div className="container-x py-6">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{heading}</h1>
      <div className="mt-6 rounded-card border border-surface-border bg-surface py-16 text-center">
        <p className="text-base font-semibold text-ink">Search is temporarily unavailable</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">
          This search didn’t run — it’s not that nothing matched. Please try again in a moment.
        </p>
        <button
          onClick={() => router.refresh()}
          className="mt-5 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
        >
          Retry
        </button>
      </div>
    </div>
  );
}
