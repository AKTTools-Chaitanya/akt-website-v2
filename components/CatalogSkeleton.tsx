/** Loading skeleton for search/listing — rendered by the route-level loading.tsx during SSR. */
export function CatalogSkeleton() {
  return (
    <div className="container-x py-6" aria-busy="true" aria-label="Loading products">
      <div className="h-7 w-48 animate-pulse rounded bg-surface-strong" />
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr] lg:gap-8">
        <div className="hidden space-y-3 lg:block">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-5 w-full animate-pulse rounded bg-surface-strong" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse rounded-card bg-surface-strong" />
          ))}
        </div>
      </div>
    </div>
  );
}
