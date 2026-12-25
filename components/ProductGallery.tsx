'use client';

import { useState } from 'react';
import Image from 'next/image';
import { uiCards } from '@/lib/theme';
import { ProductImageViewer } from '@/components/ProductImageViewer';

/**
 * PDP gallery — main image + thumbnail strip. The MAIN image is the LCP element and gets `priority`
 * (only while it's the first/default image); thumbnails and any switched-to image load lazily.
 * Every frame is a fixed `aspect-square` so there is no layout shift as images decode. Optimized via
 * next/image + sharp (WebP/AVIF), preserving the homepage P0 work.
 *
 * The hero and every thumbnail open the full-screen {@link ProductImageViewer} (zoom + pan +
 * prev/next), at that image's index — mirroring the New App's PDP, where the photo is the one thing
 * a customer wants a closer look at (a connector, a part number). The gallery owns only which photo
 * is selected and whether the viewer is open; it adds no endpoint and no business logic.
 */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  /** Which photo the full-screen viewer opens on, or null when it is closed. */
  const [openAt, setOpenAt] = useState<number | null>(null);
  const main = images[active] ?? images[0] ?? '';

  return (
    <div>
      <button
        type="button"
        onClick={() => main && setOpenAt(active)}
        aria-label={main ? `View ${name} — photo ${active + 1} of ${images.length}, full screen` : undefined}
        disabled={!main}
        className="group relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-card border border-surface-border bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        data-testid="product-gallery-open"
      >
        {main ? (
          <>
            <Image
              key={main}
              src={main}
              alt={`${name} — image ${active + 1} of ${images.length}`}
              fill
              sizes="(max-width: 1024px) 100vw, 48vw"
              priority={active === 0}
              className="object-contain p-4"
            />
            {/* Zoom affordance — a quiet hint that the photo opens full screen, on hover/focus */}
            <span
              aria-hidden
              className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-ink/60 text-white opacity-0 backdrop-blur transition group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3M11 8v6M8 11h6" />
              </svg>
            </span>
          </>
        ) : (
          <span className="flex h-full items-center justify-center text-ink-muted">No image</span>
        )}
      </button>

      {images.length > 1 && (
        <div className="scrollbar-hide mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => {
                setActive(i);
                setOpenAt(i);
              }}
              aria-label={`View ${name} — photo ${i + 1} of ${images.length}, full screen`}
              className={
                'relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-surface transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ' +
                (i === active ? 'border-brand' : 'border-surface-border hover:border-ink-muted')
              }
              data-testid={`product-gallery-thumb-${i}`}
            >
              <Image src={src} alt={uiCards ? `${name}, photo ${i + 1}` : ''} fill sizes="64px" loading="lazy" className="object-contain p-1" />
            </button>
          ))}
        </div>
      )}

      <ProductImageViewer
        open={openAt !== null}
        images={images}
        initialIndex={openAt ?? 0}
        name={name}
        /* Closing returns to the PDP untouched: the gallery owns only `openAt`, so the selected
           photo, the scroll position and the buy box are all still as they were. */
        onClose={() => setOpenAt(null)}
      />
    </div>
  );
}
