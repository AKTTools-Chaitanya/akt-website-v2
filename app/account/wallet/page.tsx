import type { Metadata } from 'next';
import { WalletScreen } from '@/components/account/wallet/WalletScreen';

export const metadata: Metadata = {
  title: 'Wallet',
  robots: { index: false, follow: false }, // account area — never indexed
};

export default function WalletPage() {
  return <WalletScreen />;
}
