import Image from 'next/image';
import Link from 'next/link';
import type { BannerView } from '@/lib/home';

/**
 * Merchandising banner(s) from the shared homepage API (hero / promotional banner sections).
 * Pure presentation — the image, copy and link target all come from the admin-configured New App
 * homepage. A banner with a resolved intent `href` is a link; otherwise it renders as a static image.
 */
export function PromoBanner({ banners }: { banners?: BannerView[] }) {
  if (!banners?.length) return null;
  return (
    <section className="container-x mt-12 sm:mt-16">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {banners.map((b) => {
          const inner = (
            <div className="group relative aspect-[16/7] overflow-hidden rounded-2xl border border-surface-border bg-surface-alt shadow-card">
              {b.image && (
                <Image
                  src={b.image}
                  alt={b.title ?? 'Offer'}
                  fill
                  sizes="(max-width:640px) 100vw, 420px"
                  className="object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              )}
              {(b.title || b.subtitle || b.ctaLabel) && (
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/55 via-black/10 to-transparent p-4">
                  {b.title && <p className="font-display text-lg font-extrabold leading-tight text-white">{b.title}</p>}
                  {b.subtitle && <p className="mt-0.5 text-[13px] font-medium text-white/85">{b.subtitle}</p>}
                  {b.ctaLabel && (
                    <span className="mt-2 inline-flex w-fit rounded-full bg-white px-3 py-1 text-[12px] font-bold text-ink">{b.ctaLabel}</span>
                  )}
                </div>
              )}
            </div>
          );
          return b.href ? (
            <Link key={b.id} href={b.href} className="block">
              {inner}
            </Link>
          ) : (
            <div key={b.id}>{inner}</div>
          );
        })}
      </div>
    </section>
  );
}
