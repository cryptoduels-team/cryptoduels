import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';
import getQueryClient from '@/shared/lib/get-query-client';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Cartera',
  description: 'Gestiona tu saldo de USDC, depósitos y retiros.',
};

// Server-side prefetch failures are non-fatal: the client refetches.
const noop = () => {};

export default async function WalletPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: balance data available immediately on client.
  // Deliberately NOT wrapped in `next: { revalidate }`: the balance moves on every
  // deposit, withdrawal and duel settlement, so a shared server cache would show a
  // stale balance as current. Freshness here is worth more than the upstream call.
  void queryClient
    .query({
      queryKey: ['wallet', 'balance'],
      queryFn: async () => {
        const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/wallet/balance`);
        if (!res.ok) return null;
        return res.json();
      },
      staleTime: 30_000,
    })
    .catch(noop);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WalletOverview />
    </HydrationBoundary>
  );
}
