import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { HistoryContent } from '@/history/ui/HistoryContent';
import getQueryClient from '@/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Historial — CryptoDuels',
  description: 'Revisa tu historial de duelos, estadísticas y resultados verificados on-chain.',
};

export default function HistoryPage() {
  const queryClient = getQueryClient();

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HistoryContent />
    </HydrationBoundary>
  );
}
