import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import getQueryClient from '@/shared/lib/get-query-client';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Cartera',
  description: 'Gestiona tu saldo de USDC, depósitos y retiros.',
};

export default async function WalletPage() {
  const queryClient = getQueryClient();

  // No server-side prefetch here: the client wallet flow reads on-chain via
  // wagmi keyed `['wallet', 'balance', address]` (query-keys factory), so a
  // `['wallet', 'balance']` prefetch would hydrate nothing.
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletOverview />
    </HydrationBoundary>
  );
}
