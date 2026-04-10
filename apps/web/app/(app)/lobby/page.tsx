import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import getQueryClient from '@/lib/get-query-client';
import { LobbyContent } from '@/lobby/ui/LobbyContent';
import { StatsBar } from '@/lobby/ui/StatsBar';

export const metadata: Metadata = {
  title: 'Lobby',
};

export default function LobbyPage() {
  const queryClient = getQueryClient();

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
