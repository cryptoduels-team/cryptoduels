import type { Metadata } from 'next';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { HistoryContent } from '@/history/ui/HistoryContent';
import getQueryClient from '@/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Historial — CryptoDuels',
  description: 'Revisa tu historial de duelos, estadísticas y resultados verificados on-chain.',
};

export default function HistoryPage() {
  const queryClient = getQueryClient();
  // When real data arrives, prefetch here:
  // void queryClient.prefetchQuery(duelHistoryOptions(address));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HistoryContent />
    </HydrationBoundary>
  );
}
