import type { Metadata } from 'next';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Wallet — CryptoDuels',
  description: 'Gestiona tu balance de USDC, depósitos y retiros.',
};

export default function WalletPage() {
  return <WalletOverview />;
}
