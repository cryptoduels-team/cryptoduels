import type { Metadata } from 'next';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { LobbyContent } from '@/lobby/ui/LobbyContent';
import { StatsBar } from '@/lobby/ui/StatsBar';
import { MOCK_STATS } from '@/lobby/data/mock-lobby';
import getQueryClient from '@/lib/get-query-client';

export const metadata: Metadata = {
  title: 'Lobby',
};

export default function LobbyPage() {
  const queryClient = getQueryClient();
  // When real data arrives, prefetch here:
  // void queryClient.prefetchQuery(lobbyDataOptions());

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="flex min-h-[100dvh] flex-col">
        <div className="flex-1">
          <LobbyContent />
        </div>
        <StatsBar stats={MOCK_STATS} />
      </div>
    </HydrationBoundary>
  );
}
