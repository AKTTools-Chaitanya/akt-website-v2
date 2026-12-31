import Image from 'next/image';
import Link from 'next/link';
import { getCategoriesMeta } from '@/lib/catalog';
import { BEST_SELLERS, sectionProducts } from '@/lib/collections';
import { categoryUrl, isListed } from '@/lib/config';
import { getHomeView } from '@/lib/home';
import { inStock } from '@/lib/price';
import { ProductGrid } from './ProductGrid';

/** A search that found nothing: how to search again, the main categories and what sells now. */
export async function NoResults({ q }: { q: string }) {
  const [cats, home] = await Promise.all([
    getCategoriesMeta().catch(() => []),
    getHomeView().catch(() => ({ sections: [] })),
  ]);
  const categories = cats.map((c) => ({ id: c.cat_id, name: c.cat_name, image: c.image, href: categoryUrl(c.slug) })).filter((c) => isListed(c.href)).slice(0, 8);
  const popular = sectionProducts(BEST_SELLERS.keys, home.sections).filter(inStock).slice(0, 8);

  return (
    <div className="container-x py-6">
      <h1 className="line-clamp-3 font-display text-2xl font-bold tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">No results for “{q}”</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-soft">
        Check the spelling, or try fewer words, such as the tool name, the brand or the phone model.
      </p>

      {categories.length > 0 && (
        <section className="mt-7">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-bold text-ink">Main categories</h2>
            <Link href="/categories" className="text-[13px] font-bold text-brand">See all</Link>
          </div>
          <div className="grid grid-cols-4 gap-x-2.5 gap-y-4 sm:gap-x-4 lg:grid-cols-8">
            {categories.map((c) => (
              <Link key={c.id} href={c.href} className="group flex min-w-0 flex-col">
                <span className="relative block aspect-square overflow-hidden rounded-2xl border border-surface-border bg-surface">
                  {c.image && <Image src={c.image} alt="" fill sizes="(min-width: 1024px) 140px, 22vw" className="object-contain p-1.5" />}
                </span>
                <span className="mt-1.5 line-clamp-2 text-center text-[12px] font-medium leading-tight text-ink group-hover:text-brand">{c.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {popular.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold text-ink">Popular products</h2>
          <ProductGrid products={popular} listName="Popular products" />
        </section>
      )}
    </div>
  );
}
