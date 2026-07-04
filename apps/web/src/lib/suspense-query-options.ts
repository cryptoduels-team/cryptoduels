import { queryOptions, type QueryFunctionContext } from '@tanstack/react-query';
import { staleTimes, type StaleDomain } from './query-options.js';

/**
 * Creates query options compatible with both `useQuery` and `useSuspenseQuery`.
 *
 * Key difference from regular `queryOptions()`: does NOT include `enabled` field,
 * which is incompatible with `useSuspenseQuery` (it throws if `enabled: false`).
 *
 * Use this factory when a query should always be available (duel detail, config)
 * and the parent component provides Suspense + ErrorBoundary.
 *
 * @example
 * const duelOptions = createSuspenseQueryOptions({
 *   queryKey: ['duels', 'detail', duelId],
 *   queryFn: () => fetchDuel(duelId),
 *   domain: 'inDuel',
 * });
 *
 * // In Client Component:
 * const { data } = useSuspenseQuery(duelOptions);
 *
 * // In Server Component (prefetch):
 * void queryClient.prefetchQuery(duelOptions);
 */
export function createSuspenseQueryOptions<
  TQueryFnData,
  TData = TQueryFnData,
>(params: {
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TQueryFnData>;
  domain: StaleDomain;
  staleTime?: number;
}) {
  return queryOptions<TQueryFnData, unknown, TData>({
    queryKey: [...params.queryKey],
    queryFn: params.queryFn,
    staleTime: params.staleTime ?? staleTimes[params.domain],
  });
}
