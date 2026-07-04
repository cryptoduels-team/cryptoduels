import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';

const PAGE_SIZE = 20;

export interface DuelHistoryItem {
  id: string;
  status: string;
  amount: string;
}

export interface DuelHistoryPage {
  duels: DuelHistoryItem[];
  nextCursor: string | null;
}

async function fetchDuelHistoryPage(
  address: string,
  params: { cursor?: string; limit: number },
): Promise<DuelHistoryPage> {
  const searchParams = new URLSearchParams({
    limit: String(params.limit),
  });
  if (params.cursor) {
    searchParams.set('cursor', params.cursor);
  }
  const response = await fetch(`/api/duels/history/${address}?${searchParams}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch duel history: ${response.status}`);
  }
  return response.json() as Promise<DuelHistoryPage>;
}

export function createDuelHistoryConfig(address: string) {
  return {
    queryKey: queryKeys.duels.history(address),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      fetchDuelHistoryPage(address, { cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: DuelHistoryPage) =>
      lastPage.nextCursor ?? undefined,
    staleTime: 60_000,
    enabled: !!address,
  };
}

export function useDuelHistory(
  address: string,
): UseInfiniteQueryResult<DuelHistoryPage, Error> {
  return useInfiniteQuery(createDuelHistoryConfig(address));
}
