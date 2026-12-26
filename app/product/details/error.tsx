'use client';

/** The product could not be loaded just now (a server problem, not a missing product). */
export default function ProductError() {
  return (
    <div className="container-x py-16 text-center">
      <h1 className="text-xl font-bold text-ink">This product couldn&rsquo;t load</h1>
      <p className="mt-2 text-ink-muted">Please try again in a moment.</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-6 min-h-[44px] rounded-xl bg-brand px-6 text-sm font-semibold text-white">Try again</button>
    </div>
  );
}
