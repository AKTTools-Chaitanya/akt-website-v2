'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export type Tile = { id: string; name: string; slug: string; image: string; href: string };

/**
 * The All Categories screen. On mobile it mirrors the New App: a Categories / Brands segmented toggle
 * over a photo-tile grid. On desktop only categories show here — Brands is its own page, reached from
 * the top nav — so the toggle is hidden and the grid is categories.
 */
export function CategoriesBrowse({ categories, brands }: { categories: Tile[]; brands: Tile[] }) {
  const [tab, setTab] = useState<'categories' | 'brands'>('categories');
  const router = useRouter();
  // Old saved links to /categories#brands: the Brands tab on phones, the Brands page on desktop (no tabs there).
  useEffect(() => {
    if (window.location.hash !== '#brands') return;
    if (window.matchMedia?.('(min-width: 1024px)').matches) router.replace('/brands');
    else setTab('brands');
  }, [router]);
  const mobileItems = tab === 'categories' ? categories : brands;

  return (
    <>
      {/* Mobile: Categories / Brands toggle */}
      <div className="mt-1 lg:hidden">
        <div role="tablist" aria-label="Browse" className="flex gap-1 rounded-full bg-surface-alt p-1.5">
          {(['categories', 'brands'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-full py-2.5 text-[15px] font-bold capitalize transition ${
                tab === t ? 'bg-surface text-ink shadow-card' : 'text-ink-soft'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <Grid items={mobileItems} brand={tab === 'brands'} />
      </div>

      {/* Desktop: categories only (Brands lives in the top nav) */}
      <div className="hidden lg:block">
        <Grid items={categories} brand={false} />
      </div>
    </>
  );
}

function Grid({ items, brand }: { items: Tile[]; brand: boolean }) {
  return (
    <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {items.map((it) => (
        <Link key={it.id} href={it.href} className="group flex flex-col">
          <div className={`relative flex items-center justify-center overflow-hidden rounded-2xl border border-surface-border bg-surface transition group-hover:shadow-hover ${brand ? 'aspect-[4/3] p-5' : 'aspect-square p-3'}`}>
            {it.image ? (
              <Image src={it.image} alt={it.name} fill sizes="(max-width: 640px) 45vw, 200px" className={`object-contain transition duration-300 group-hover:scale-[1.04] ${brand ? 'p-4' : 'p-2'}`} />
            ) : (
              <span className="px-2 text-center text-sm font-bold text-ink">{it.name}</span>
            )}
          </div>
          <span className="mt-2 line-clamp-2 text-center text-[13px] font-medium text-ink group-hover:text-brand">{it.name}</span>
        </Link>
      ))}
    </div>
  );
}
