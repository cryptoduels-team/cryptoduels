import { dehydrate, type FetchQueryOptions, type QueryClient } from '@tanstack/react-query';

/**
 * Prefetches multiple queries on the server and returns the dehydrated
 * state for `<HydrationBoundary>`.
 *
 * Uses `void` (no await) for streaming — data arrives at the client
 * as it resolves, without blocking the server response.
 *
 * @example
 * // app/dashboard/page.tsx (Server Component)
 * import { HydrationBoundary } from '@tanstack/react-query'
 * import { getQueryClient } from '@/shared/lib/query-client'
 * import { createHydrationState } from '@/shared/lib/prefetch-query'
 * import { usdcBalanceOptions } from '@/wallet/queries'
 *
 * export default async function DashboardPage({ params }) {
 *   const { address } = await params
 *   const queryClient = getQueryClient()
 *   const state = createHydrationState(queryClient, [
 *     usdcBalanceOptions(address),
 *   ])
 *   return (
 *     <HydrationBoundary state={state}>
 *       <DashboardClient address={address} />
 *     </HydrationBoundary>
 *   )
 * }
 */
export function createHydrationState(
  queryClient: QueryClient,
  optionsList: ReadonlyArray<FetchQueryOptions>,
) {
  for (const options of optionsList) {
    void queryClient.prefetchQuery(options);
  }
  return dehydrate(queryClient);
}
