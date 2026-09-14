import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';
import getQueryClient from '@/shared/lib/get-query-client';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Cartera — CryptoDuels',
  description: 'Gestiona tu saldo de USDC, depósitos y retiros.',
};

export default async function WalletPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: balance data available immediately on client
  void queryClient.prefetchQuery({
    queryKey: ['wallet', 'balance'],
    queryFn: async () => {
      const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/wallet/balance`);
      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 30_000,
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletOverview />
    </HydrationBoundary>
  );
}
