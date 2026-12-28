import { HomeListPage, listMetadata, type ListPageProps } from '@/components/HomeListPage';

export const generateMetadata = (props: ListPageProps) => listMetadata(props);

export default function ListTabPage(props: ListPageProps) {
  return <HomeListPage {...props} />;
}
