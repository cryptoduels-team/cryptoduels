import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';
import { LobbyContent } from '@/lobby/ui/LobbyContent';
import { StatsBar } from '@/lobby/ui/StatsBar';
import getQueryClient from '@/shared/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Salón — CryptoDuels',
};

export default async function LobbyPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: eliminates loading flash on client navigation
  void queryClient.prefetchQuery({
    queryKey: ['config', 'feeTiers'],
    queryFn: async () => {
      const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/config/fee-tiers`);
      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 60_000,
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="flex min-h-[100dvh] flex-col">
        <div className="flex-1">
          <LobbyContent />
        </div>
        <StatsBar />
      </div>
    </HydrationBoundary>
  );
}
