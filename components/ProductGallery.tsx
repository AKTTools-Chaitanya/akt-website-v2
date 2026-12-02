'use client';

import { useState } from 'react';
import Image from 'next/image';

/**
 * PDP gallery — main image + thumbnail strip. The MAIN image is the LCP element and gets `priority`
 * (only while it's the first/default image); thumbnails and any switched-to image load lazily.
 * Every frame is a fixed `aspect-square` so there is no layout shift as images decode. Optimized via
 * next/image + sharp (WebP/AVIF), preserving the homepage P0 work.
 */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  const main = images[active] ?? images[0] ?? '';

  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-card border border-surface-border bg-surface">
        {main ? (
          <Image
            key={main}
            src={main}
            alt={`${name} — image ${active + 1} of ${images.length}`}
            fill
            sizes="(max-width: 1024px) 100vw, 48vw"
            priority={active === 0}
            className="object-contain p-4"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-ink-muted">No image</div>
        )}
      </div>

      {images.length > 1 && (
        <div className="scrollbar-hide mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`View image ${i + 1}`}
              aria-pressed={i === active}
              className={
                'relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-surface transition ' +
                (i === active ? 'border-brand' : 'border-surface-border hover:border-ink-muted')
              }
            >
              <Image src={src} alt="" fill sizes="64px" loading="lazy" className="object-contain p-1" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
