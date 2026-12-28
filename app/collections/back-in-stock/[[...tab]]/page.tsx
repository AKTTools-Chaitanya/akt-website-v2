import { HomeListPage, listMetadata, type ListPageProps } from '@/components/HomeListPage';
import { BACK_IN_STOCK } from '@/lib/home-lists';

export const generateMetadata = (props: ListPageProps) => listMetadata(BACK_IN_STOCK, props);

export default function BackInStockPage(props: ListPageProps) {
  return <HomeListPage list={BACK_IN_STOCK} {...props} />;
}
