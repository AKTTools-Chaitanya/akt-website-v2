import type { Metadata } from 'next';
import { getHomeView } from '@/lib/home';
import { BEST_SELLERS, sectionProducts } from '@/lib/collections';
import { HomeListPage, listMetadata, type ListPageProps } from '@/components/HomeListPage';
import { ProductListPage } from '@/components/ProductListPage';
import { buildMetadata } from '@/lib/seo';

/** Best Sellers, and the first tab of each "See all" list (lib/home-lists). Other tabs: ./[tab]. */
export function generateMetadata(props: ListPageProps): Metadata {
  return props.params.slug === 'best-sellers' ? buildMetadata(BEST_SELLERS) : listMetadata(props);
}

export default async function CollectionPage(props: ListPageProps) {
  if (props.params.slug !== 'best-sellers') return <HomeListPage {...props} />;
  const { keys, title, description, path } = BEST_SELLERS;
  const products = sectionProducts(keys, (await getHomeView()).sections);
  return <ProductListPage title={title} description={description} path={path} listName={title} products={products} emptyText="This collection is being refreshed." />;
}
