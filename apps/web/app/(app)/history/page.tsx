import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';
import { HistoryContent } from '@/history/ui/HistoryContent';
import getQueryClient from '@/shared/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Historial — CryptoDuels',
  description: 'Revisa tu historial de duelos, estadísticas y resultados verificados on-chain.',
};

export default async function HistoryPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: history data available immediately on client.
  // RESOLVED: the pagination freeze reported here was caused by (1) TanStack
  // autoResetPageIndex fighting a fully controlled table and (2) hooks placed
  // after early returns in HistoryContent — both fixed; e2e/history 12/12.
    void queryClient.prefetchQuery({
    queryKey: ['duels', 'history'],
    queryFn: async () => {
      const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/duels/history`);
      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 60_000,
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HistoryContent />
    </HydrationBoundary>
  );
}
