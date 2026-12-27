import Link from 'next/link';
import { getCategoryNav, getBrands } from '@/lib/catalog';
import { brandUrl, isListed } from '@/lib/config';
import { Collapsible } from './Collapsible';

/**
 * Home-page SEO / discovery block — kept at the BOTTOM of the page only (never between sections). It
 * is internal linking to every category, subcategory and brand, which is the real SEO value, so it
 * stays in the page on mobile too (mobile-first indexing) but renders collapsed there (see Collapsible).
 * All data is the existing cached taxonomy / brand list — no new backend.
 */
export async function SeoLinks() {
  const [allNav, allBrands] = await Promise.all([getCategoryNav().catch(() => []), getBrands().catch(() => [])]);
  const nav = allNav.filter((c) => isListed(c.href));
  const brands = allBrands.filter((b) => isListed(brandUrl(b.slug)));
  if (!nav.length && !brands.length) return null;

  const sep = <i className="not-italic text-surface-border">|</i>;
  const withSep = (nodes: React.ReactNode[]) => nodes.flatMap((n, i) => (i ? [sep, n] : [n]));

  return (
    <section className="container-x mt-10 border-t border-surface-border pt-8 sm:mt-12">
      <div className="flex flex-col gap-4">
        <Collapsible title="Popular searches">
          <div className="flex flex-col gap-2 text-[13px] leading-7">
            <div className="flex gap-3">
              <span className="w-20 shrink-0 font-bold text-ink">Categories</span>
              <span className="text-ink-soft [&_a:hover]:text-brand">
                {withSep(nav.map((c) => (<Link key={c.id} href={c.href}>{c.name}</Link>)))}
              </span>
            </div>
            {brands.length > 0 && (
              <div className="flex gap-3">
                <span className="w-20 shrink-0 font-bold text-ink">Brands</span>
                <span className="text-ink-soft [&_a:hover]:text-brand">
                  {withSep(brands.map((b) => (<Link key={String(b.brand_id)} href={brandUrl(b.slug)}>{b.brand_name}</Link>)))}
                </span>
              </div>
            )}
          </div>
        </Collapsible>

        <Collapsible title="Browse by subcategory">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            {nav.filter((c) => c.subcategories.length).map((c) => (
              <div key={c.id} className="flex flex-col gap-1.5">
                <Link href={c.href} className="text-[13.5px] font-bold text-ink hover:text-brand">{c.name}</Link>
                {c.subcategories.slice(0, 8).map((s) => (
                  <Link key={s.id} href={s.href} className="text-[12.5px] text-ink-muted hover:text-brand">{s.name}</Link>
                ))}
              </div>
            ))}
          </div>
        </Collapsible>
      </div>

      <p className="mt-6 text-[12.5px] leading-relaxed text-ink-muted">
        AKTTOOLS (Akinfo Tools) — genuine mobile &amp; laptop repair tools and spare parts: microscopes, soldering &amp; rework
        stations, OCA and screen separator machines, DC power supplies, reballing stencils and more, from Mechanic, Sunshine,
        RELIFE, 2UUL, MaAnt and Quick. GST invoice, all-inclusive pricing, dispatched across India.
      </p>
    </section>
  );
}
