import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';
import { HistoryContent } from '@/history/ui/HistoryContent';
import getQueryClient from '@/shared/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Historial',
  description: 'Revisa tu historial de duelos, estadísticas y resultados verificados on-chain.',
};

// Server-side prefetch failures are non-fatal: the client refetches.
const noop = () => {};

export default async function HistoryPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: history data available immediately on client.
  // RESOLVED: the pagination freeze reported here was caused by (1) TanStack
  // autoResetPageIndex fighting a fully controlled table and (2) hooks placed
  // after early returns in HistoryContent — both fixed; e2e/history 12/12.
  void queryClient
    .query({
      queryKey: ['duels', 'history'],
      queryFn: async () => {
        // Server-side cache matches the client staleTime below. Without it Next 16
        // treats the fetch as no-store and every SSR request re-hits the worker,
        // even though the client already considers this data fresh for 60 s.
        const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/duels/history`, {
          next: { revalidate: 60 },
        });
        if (!res.ok) return null;
        return res.json();
      },
      staleTime: 60_000,
    })
    .catch(noop);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HistoryContent />
    </HydrationBoundary>
  );
}
