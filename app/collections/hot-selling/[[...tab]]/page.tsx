import { HomeListPage, listMetadata, type ListPageProps } from '@/components/HomeListPage';
import { HOT_SELLING } from '@/lib/home-lists';

export const generateMetadata = (props: ListPageProps) => listMetadata(HOT_SELLING, props);

export default function HotSellingPage(props: ListPageProps) {
  return <HomeListPage list={HOT_SELLING} {...props} />;
}
