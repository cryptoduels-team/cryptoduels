import type { Metadata } from 'next';
import { WithdrawPage } from '@/wallet/withdraw/WithdrawPage';

export const metadata: Metadata = {
  title: 'Retirar USDC — CryptoDuels',
  description: 'Retira USDC de tu cuenta de CryptoDuels a tu wallet.',
};

export default function WalletWithdrawPage() {
  return <WithdrawPage />;
}
