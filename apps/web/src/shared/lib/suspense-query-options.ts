import {
  queryOptions,
  type QueryFunction,
  type QueryKey,
} from "@tanstack/react-query";

interface SuspenseQueryOptions {
  staleTime?: number;
  gcTime?: number;
}

/**
 * Creates query options compatible with `useSuspenseQuery`.
 *
 * Uses TanStack Query's `queryOptions()` factory for typed shared definitions
 * (v5.96 ESLint rule `prefer-query-options`). Does NOT include `enabled`
 * — `useSuspenseQuery` throws if `enabled: false`.
 *
 * The `queryKey` is spread (copied) to prevent the caller from mutating
 * the original array.
 *
 * @example
 * const duelOptions = createSuspenseQueryOptions(
 *   ["duels", "detail", duelId],
 *   () => fetchDuelStatus(duelId),
 * );
 * // In Client Component with Suspense boundary:
 * const { data } = useSuspenseQuery(duelOptions);
 *
 * @param queryKey - Cache key array (copied internally)
 * @param queryFn - Async function returning the query data
 * @param options.staleTime - Override default 5s staleTime
 * @param options.gcTime - Override default gcTime
 */
export function createSuspenseQueryOptions<TData>(
  queryKey: QueryKey,
  queryFn: QueryFunction<TData, QueryKey>,
  options?: SuspenseQueryOptions,
) {
  return queryOptions({
    queryKey: [...queryKey],
    queryFn,
    staleTime: options?.staleTime ?? 5_000,
    ...(options?.gcTime !== undefined ? { gcTime: options.gcTime } : {}),
  });
}
