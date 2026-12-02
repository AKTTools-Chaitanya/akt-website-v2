import Link from 'next/link';

/**
 * Homepage SEO intro + internal links (Phase 5 Batch 2). Factual copy from the company's own About
 * page; links point at the top organic/revenue categories (GSC + sales evidence in the growth audit)
 * so the homepage passes relevance and link equity to them. Real category slugs only; no filler.
 */
const POPULAR: { label: string; href: string }[] = [
  { label: 'Mobile Repairing Tools', href: '/product-category/mobile-repairing-tools' },
  { label: 'Mobile Motherboards', href: '/product-category/mobile-motherboard' },
  { label: 'Microscopes', href: '/product-category/microscope' },
  { label: 'Measuring Instruments', href: '/product-category/multimeters' },
  { label: 'DC Power Supplies', href: '/product-category/power-supply' },
  { label: 'All categories', href: '/categories' },
];

// Top brands by revenue (growth audit) — HTML links so the homepage feeds link equity to brand pages.
const BRANDS: { label: string; href: string }[] = [
  { label: 'Mechanic', href: '/product-category/popular-brands/mechanic' },
  { label: '2UUL', href: '/product-category/popular-brands/2uul-brand' },
  { label: 'Sunshine', href: '/product-category/popular-brands/sunshine' },
  { label: 'Relife', href: '/product-category/popular-brands/relife' },
  { label: 'MaAnt', href: '/product-category/popular-brands/maant' },
  { label: 'Quick', href: '/product-category/popular-brands/quick' },
  { label: 'Qianli', href: '/product-category/popular-brands/qianli' },
  { label: 'All brands', href: '/categories#brands' },
];

export function HomeIntro() {
  return (
    <section className="container-x mt-12 border-t border-surface-border pt-8">
      <h2 className="font-display text-xl font-bold tracking-[-0.01em] text-ink">Mobile &amp; laptop repair tools and spare parts</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
        AKTTOOLS (Akinfo Tools) is a leading Indian supplier of mobile and laptop repair tools and genuine spare parts, based
        in Karol Bagh, New Delhi. We stock equipment for every repair bench &mdash; microscopes, soldering and SMD rework
        stations, OCA and screen machines, power supplies, programmers and opening tools &mdash; alongside spare parts and
        motherboards, from brands like Mechanic, Sunshine, RELIFE, 2UUL and Quick. Prices include all taxes, with a GST invoice
        and dispatch across India.
      </p>
      <nav aria-label="Popular categories" className="mt-4 flex flex-wrap gap-2.5">
        {POPULAR.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="rounded-lg border border-surface-border px-3.5 py-2 text-[13px] font-medium text-ink transition hover:border-brand hover:text-brand"
          >
            {c.label}
          </Link>
        ))}
      </nav>

      <h3 className="mt-6 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-muted">Popular brands</h3>
      <nav aria-label="Popular brands" className="mt-3 flex flex-wrap gap-2.5">
        {BRANDS.map((b) => (
          <Link
            key={b.href}
            href={b.href}
            className="rounded-lg border border-surface-border px-3.5 py-2 text-[13px] font-medium text-ink transition hover:border-brand hover:text-brand"
          >
            {b.label}
          </Link>
        ))}
      </nav>
    </section>
  );
}
