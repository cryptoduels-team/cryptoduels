import type { Metadata } from 'next';
import { DepositPage } from '@/wallet/deposit/DepositPage';

export const metadata: Metadata = {
  title: 'Depositar USDC — CryptoDuels',
  description: 'Deposita USDC en tu cuenta de CryptoDuels para comenzar a jugar.',
};

export default function WalletDepositPage() {
  return <DepositPage />;
}
