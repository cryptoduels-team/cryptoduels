import type { Metadata } from 'next';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { WalletOverview } from '@/wallet/balance/WalletOverview';
import getQueryClient from '@/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Wallet — CryptoDuels',
  description: 'Gestiona tu balance de USDC, depósitos y retiros.',
};

export default function WalletPage() {
  const queryClient = getQueryClient();
  // When real data arrives, prefetch here:
  // void queryClient.prefetchQuery(walletBalanceOptions(address));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletOverview />
    </HydrationBoundary>
  );
}
