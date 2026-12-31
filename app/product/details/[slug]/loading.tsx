/**
 * Taller than the screen on purpose. With a short one, a product tapped from far down a list opened too low on
 * phones: Next saw the top still on screen and did not scroll up, then Chrome held the page end in place while
 * the product came in, so the photo and name were above the screen.
 */
export default function Loading() {
  return (
    <div className="container-x min-h-[200vh] py-6 lg:py-10" aria-busy="true" aria-label="Loading product">
      <div className="h-4 w-48 animate-pulse rounded bg-surface-strong" />
      <div className="mt-4 grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="aspect-square animate-pulse rounded-card bg-surface-strong" />
        <div className="space-y-4">
          <div className="h-8 w-3/4 animate-pulse rounded bg-surface-strong" />
          <div className="h-8 w-32 animate-pulse rounded bg-surface-strong" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-surface-strong" />
          <div className="h-24 w-full animate-pulse rounded bg-surface-strong" />
        </div>
      </div>
    </div>
  );
}
