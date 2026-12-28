import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getHomeView } from '@/lib/home';
import { sectionProducts } from '@/lib/collections';
import { LISTS, getListPage, type HomeList, type ListTab } from '@/lib/home-lists';
import { parseCatalogParams, type CatalogParams } from '@/lib/query';
import { buildMetadata } from '@/lib/seo';
import { Pagination } from './Pagination';
import { ProductListPage } from './ProductListPage';

export type ListPageProps = { params: { slug: string; tab?: string }; searchParams: Record<string, string | string[] | undefined> };

function resolve({ params, searchParams }: ListPageProps): { list: HomeList; tab: ListTab; page: CatalogParams } | null {
  const list = Object.hasOwn(LISTS, params.slug) ? LISTS[params.slug] : undefined;
  const path = `/collections/${params.slug}${params.tab ? `/${params.tab}` : ''}`;
  const tab = list?.tabs.find((t) => t.path === path);
  // Only the page number: these lists have one order and no filters.
  return list && tab ? { list, tab, page: { ...parseCatalogParams({}), page: parseCatalogParams({ page: searchParams.page }).page } } : null;
}

const heading = (list: HomeList, tab: ListTab) => (list.tabs.length > 1 ? `${list.title}: ${tab.label}` : list.title);

/** Later pages are not indexed and point at page 1, the same rule as category pages. */
export function listMetadata(props: ListPageProps): Metadata {
  const at = resolve(props);
  if (!at) return { title: 'Not found', robots: { index: false, follow: false } };
  return buildMetadata({ title: heading(at.list, at.tab), description: at.list.description, path: at.tab.path, noindex: at.page.page > 1 });
}

/** The page behind "See all" on a home rail: one tab's whole list, 20 products a page. */
export async function HomeListPage(props: ListPageProps) {
  const at = resolve(props);
  if (!at) notFound();
  const { list, tab, page } = at;

  const full = await getListPage(list, tab, page.page);
  if (full === null && page.page > 1) {
    const first = await getListPage(list, tab);
    if (first && page.page > first.totalPages) notFound();
  }
  // The list did not answer: page 1 still shows what the home page has.
  const products = full?.products ?? (page.page === 1 ? sectionProducts([tab.section], (await getHomeView()).sections) : []);

  return (
    <ProductListPage
      title={heading(list, tab)}
      description={list.description}
      path={tab.path}
      listName={list.title}
      products={products}
      total={full?.total}
      emptyText="This list is being refreshed. Please try again shortly."
      schema={page.page === 1}
      tabs={
        list.tabs.length > 1 && (
          <nav aria-label={list.title} className="scrollbar-hide mt-4 overflow-x-auto">
            <div className="inline-flex gap-0.5 rounded-full bg-surface-alt p-[3px]">
              {list.tabs.map((t) => (
                <Link key={t.path} href={t.path} aria-current={t === tab ? 'page' : undefined} className={`flex h-[34px] items-center whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition ${t === tab ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
                  {t.label}
                </Link>
              ))}
            </div>
          </nav>
        )
      }
      footer={full && <Pagination basePath={tab.path} params={page} totalPages={full.totalPages} />}
    />
  );
}
