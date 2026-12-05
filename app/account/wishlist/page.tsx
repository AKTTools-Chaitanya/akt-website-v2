import type { Metadata } from 'next';
import { WishlistScreen } from '@/components/account/wishlist/WishlistScreen';

export const metadata: Metadata = {
  title: 'Wishlist',
  robots: { index: false, follow: false }, // account area — never indexed
};

export default function WishlistPage() {
  return <WishlistScreen />;
}
