import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Product } from '@/lib/types';
import { breadcrumbSchema, itemListSchema } from '@/lib/seo';
import { productUrl } from '@/lib/config';
import { JsonLd } from './JsonLd';
import { ProductGrid } from './ProductGrid';

/** The page layout shared by Best Sellers and every "See all" list. */
export function ProductListPage({
  title,
  description,
  path,
  listName,
  products,
  emptyText,
  total,
  tabs,
  footer,
  schema = true,
}: {
  title: string;
  description: string;
  path: string;
  listName: string;
  products: Product[];
  emptyText: string;
  /** How many products the whole list holds; shown when known. */
  total?: number;
  tabs?: ReactNode;
  footer?: ReactNode;
  schema?: boolean;
}) {
  return (
    <div className="container-x py-6">
      {schema && products.length > 0 && (
        <JsonLd
          data={[
            breadcrumbSchema([{ name: 'Home', url: '/' }, { name: title, url: path }]),
            itemListSchema(products.map((p) => ({ name: p.pro_name, url: productUrl(p.pro_url) })), { name: title }),
          ]}
        />
      )}
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-brand">Home</Link>
        <span>/</span>
        <span className="text-ink">{title}</span>
      </nav>

      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">{title}</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{description}</p>
      {tabs}
      {total != null && total > 0 && <p className="mt-4 text-sm font-bold text-ink">{total.toLocaleString('en-IN')} {total === 1 ? 'product' : 'products'}</p>}

      <div className="mt-4">
        {products.length > 0 ? (
          <ProductGrid products={products} listName={listName} />
        ) : (
          <div className="rounded-card border border-surface-border bg-surface px-6 py-12 text-center">
            <p className="text-sm text-ink-soft">{emptyText}</p>
            <Link href="/categories" className="mt-4 inline-flex rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white">
              Browse all categories
            </Link>
          </div>
        )}
      </div>
      {footer}
    </div>
  );
}
