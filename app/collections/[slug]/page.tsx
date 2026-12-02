import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getHomeView } from '@/lib/home';
import { getCollection } from '@/lib/collections';
import { ProductGrid } from '@/components/ProductGrid';
import { buildMetadata } from '@/lib/seo';

/**
 * Curated collection landing pages (ED-1 fix). These reuse the EXISTING shared `api-app-home`
 * sections — no second config, no new backend, no DB. Each named collection renders the product set
 * the New App already curates, server-rendered and SEO-friendly. The empty-query `/search` dead-end
 * (which the shared search endpoint cannot answer) is replaced by these real destinations.
 * The slug → section-key map lives in `lib/collections.ts` (unit-tested).
 */
export const revalidate = 300;

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const c = getCollection(params.slug);
  if (!c) return { title: 'Collection', robots: { index: false, follow: false } };
  return buildMetadata({ title: c.title, description: c.description, path: `/collections/${params.slug}` });
}

export default async function CollectionPage({ params }: { params: { slug: string } }) {
  const c = getCollection(params.slug);
  if (!c) notFound();

  const view = await getHomeView();
  const section = view.sections.find((s) => s.key === c.key && s.kind === 'products');
  const products = section?.products ?? [];

  return (
    <div className="container-x py-6">
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-brand">Home</Link>
        <span>/</span>
        <span className="text-ink">{c.title}</span>
      </nav>

      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">{c.title}</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{c.description}</p>

      <div className="mt-6">
        {products.length > 0 ? (
          <ProductGrid products={products} />
        ) : (
          <div className="rounded-card border border-surface-border bg-surface px-6 py-12 text-center">
            <p className="text-sm text-ink-soft">This collection is being refreshed.</p>
            <Link href="/categories" className="mt-4 inline-flex rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white">
              Browse all categories
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
