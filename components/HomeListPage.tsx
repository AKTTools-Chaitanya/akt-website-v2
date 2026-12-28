import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getHomeView } from '@/lib/home';
import { getListPage, type HomeList, type ListTab } from '@/lib/home-lists';
import { breadcrumbSchema, buildMetadata, itemListSchema } from '@/lib/seo';
import { productUrl } from '@/lib/config';
import { JsonLd } from './JsonLd';
import { ProductGrid } from './ProductGrid';

export type ListPageProps = { params: { tab?: string[] }; searchParams: { page?: string | string[] } };

function resolve(list: HomeList, { params, searchParams }: ListPageProps): { tab: ListTab; page: number } | null {
  const path = [list.tabs[0]!.path, ...(params.tab ?? [])].join('/');
  const tab = list.tabs.find((t) => t.path === path);
  const n = Number(searchParams.page);
  return tab ? { tab, page: Number.isInteger(n) && n > 0 ? n : 1 } : null;
}

const heading = (list: HomeList, tab: ListTab) => `${list.title}: ${tab.label}`;
const pageHref = (tab: ListTab, page: number) => (page > 1 ? `${tab.path}?page=${page}` : tab.path);

/** Later pages are not indexed and point at page 1, the same rule as category pages. */
export function listMetadata(list: HomeList, props: ListPageProps): Metadata {
  const at = resolve(list, props);
  if (!at) return { title: 'Not found', robots: { index: false, follow: false } };
  return buildMetadata({ title: heading(list, at.tab), description: list.description, path: at.tab.path, noindex: at.page > 1 });
}

/** The page behind "See all" on Back in Stock and Hot Selling: one tab's whole list, 20 products a page. */
export async function HomeListPage({ list, ...props }: { list: HomeList } & ListPageProps) {
  const at = resolve(list, props);
  if (!at) notFound();
  const { tab, page } = at;

  const full = await getListPage(list, tab, page);
  if (full && !full.products.length && page > 1) notFound();
  // The list did not answer: page 1 still shows what the home page has.
  const products = full?.products ?? (page === 1 ? (await getHomeView()).sections.find((s) => s.key === tab.section)?.products ?? [] : []);
  const title = heading(list, tab);

  return (
    <div className="container-x py-6">
      {page === 1 && products.length > 0 && (
        <JsonLd
          data={[
            breadcrumbSchema([{ name: 'Home', url: '/' }, { name: title, url: tab.path }]),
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
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{list.description}</p>

      <nav aria-label={list.title} className="scrollbar-hide mt-4 overflow-x-auto">
        <div className="inline-flex gap-0.5 rounded-full bg-surface-alt p-[3px]">
          {list.tabs.map((t) => (
            <Link key={t.path} href={t.path} aria-current={t === tab ? 'page' : undefined} className={`flex h-[34px] items-center whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition ${t === tab ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
              {t.label}
            </Link>
          ))}
        </div>
      </nav>

      <div className="mt-6">
        {products.length > 0 ? (
          <ProductGrid products={products} listName={list.title} />
        ) : (
          <p className="rounded-card border border-surface-border bg-surface px-6 py-12 text-center text-sm text-ink-soft">
            {full ? `Nothing in ${tab.label} right now.` : 'This list is being refreshed. Please try again shortly.'}
          </p>
        )}
      </div>

      {(page > 1 || full?.hasMore) && (
        <nav className="mt-8 flex items-center justify-center gap-3 text-sm text-ink-soft" aria-label="Pagination">
          {page > 1 && <PageLink href={pageHref(tab, page - 1)}>← Prev</PageLink>}
          <span>Page {page}</span>
          {full?.hasMore && <PageLink href={pageHref(tab, page + 1)}>Next →</PageLink>}
        </nav>
      )}
    </div>
  );
}

function PageLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="flex h-11 items-center rounded-lg border border-surface-border bg-surface px-4 hover:shadow-hover">{children}</Link>;
}
