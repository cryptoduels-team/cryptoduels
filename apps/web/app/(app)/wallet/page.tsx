import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import getQueryClient from '@/lib/get-query-client';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Wallet — CryptoDuels',
  description: 'Gestiona tu balance de USDC, depósitos y retiros.',
};

export default function WalletPage() {
  const queryClient = getQueryClient();

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletOverview />
    </HydrationBoundary>
  );
}
