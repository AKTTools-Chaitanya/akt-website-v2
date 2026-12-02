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
    </section>
  );
}
