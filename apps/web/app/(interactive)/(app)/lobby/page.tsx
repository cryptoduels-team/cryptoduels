import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { webEnv } from '@/config/env.server';
import { LobbyContent } from '@/lobby/ui/LobbyContent';
import { StatsBar } from '@/lobby/ui/StatsBar';
import getQueryClient from '@/shared/lib/get-query-client';
import { lobbyMetadata } from '@/shared/lib/site-metadata';

export const metadata = lobbyMetadata;

// Server-side prefetch failures are non-fatal: the client refetches.
const noop = () => {};

export default async function LobbyPage() {
  const queryClient = getQueryClient();

  // Server-side prefetch: eliminates loading flash on client navigation
  void queryClient
    .query({
      queryKey: ['config', 'feeTiers'],
      queryFn: async () => {
        // Server-side cache matches the client staleTime below. Fee tiers only change
        // on an admin transaction, so a no-store fetch on every SSR request was pure
        // waste; Next 16 treats a bare fetch as no-store.
        const res = await fetch(`${webEnv.NEXT_PUBLIC_API_URL}/api/config/fee-tiers`, {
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
      <div className="flex min-h-[100dvh] flex-col">
        <div className="flex-1">
          <LobbyContent />
        </div>
        <StatsBar />
      </div>
    </HydrationBoundary>
  );
}
